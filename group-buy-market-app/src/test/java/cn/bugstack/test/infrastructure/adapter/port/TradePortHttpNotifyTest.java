package cn.bugstack.test.infrastructure.adapter.port;

import cn.bugstack.domain.trade.adapter.repository.ITradeRepository;
import cn.bugstack.domain.trade.model.entity.NotifyTaskEntity;
import cn.bugstack.domain.trade.model.valobj.NotifyTypeEnumVO;
import cn.bugstack.domain.trade.service.task.TradeTaskService;
import cn.bugstack.infrastructure.adapter.port.TradePort;
import cn.bugstack.infrastructure.event.EventPublisher;
import cn.bugstack.infrastructure.gateway.GroupBuyNotifyService;
import cn.bugstack.infrastructure.redis.IRedisService;
import com.sun.net.httpserver.HttpServer;
import okhttp3.ConnectionPool;
import okhttp3.OkHttpClient;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.mockito.Mockito;
import org.redisson.api.RLock;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * HTTP 拼团回调送达判定：2xx 且响应内容为 success 才算成功。不依赖 Spring 容器、数据库、Redis。
 */
public class TradePortHttpNotifyTest {

    private final AtomicInteger requestCount = new AtomicInteger();
    private volatile int replyStatus;
    private volatile String replyBody;

    private HttpServer server;
    private ConnectionPool connectionPool;
    private ITradeRepository repository;
    private EventPublisher publisher;
    private TradeTaskService tradeTaskService;

    @Before
    public void setUp() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/notify", exchange -> {
            requestCount.incrementAndGet();
            byte[] bytes = replyBody.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(replyStatus, bytes.length == 0 ? -1 : bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        connectionPool = new ConnectionPool();
        GroupBuyNotifyService notifyService = new GroupBuyNotifyService();
        ReflectionTestUtils.setField(notifyService, "okHttpClient",
                new OkHttpClient.Builder().proxy(Proxy.NO_PROXY).connectionPool(connectionPool).build());

        RLock lock = Mockito.mock(RLock.class);
        // 与真实的锁一致：线程带有中断标记时，等待锁会抛出 InterruptedException 并清除标记
        when(lock.tryLock(anyLong(), anyLong(), any(TimeUnit.class))).thenAnswer(invocation -> {
            if (Thread.interrupted()) throw new InterruptedException();
            return true;
        });
        IRedisService redisService = Mockito.mock(IRedisService.class);
        when(redisService.getLock(anyString())).thenReturn(lock);
        publisher = Mockito.mock(EventPublisher.class);

        TradePort port = new TradePort();
        ReflectionTestUtils.setField(port, "groupBuyNotifyService", notifyService);
        ReflectionTestUtils.setField(port, "redisService", redisService);
        ReflectionTestUtils.setField(port, "publisher", publisher);

        repository = Mockito.mock(ITradeRepository.class);
        tradeTaskService = new TradeTaskService();
        ReflectionTestUtils.setField(tradeTaskService, "repository", repository);
        ReflectionTestUtils.setField(tradeTaskService, "port", port);
    }

    @After
    public void tearDown() {
        // 清除中断标记，避免影响其他用例
        Thread.interrupted();
        server.stop(0);
        connectionPool.evictAll();
    }

    @Test
    public void success_isDelivered() throws Exception {
        assertDelivered(200, "success");
    }

    @Test
    public void successWithWhitespace_isDelivered() throws Exception {
        assertDelivered(200, " success\n");
    }

    @Test
    public void error_isRetried() throws Exception {
        assertRetried(200, "error");
    }

    @Test
    public void emptyBody_isRetried() throws Exception {
        assertRetried(200, "");
    }

    @Test
    public void status500_isRetried() throws Exception {
        assertRetried(500, "{\"code\":\"0001\"}");
    }

    @Test
    public void status500WithSuccessBody_isRetried() throws Exception {
        assertRetried(500, "success");
    }

    @Test
    public void retriesExhausted_isMarkedError() throws Exception {
        NotifyTaskEntity task = httpTask(notifyUrl(), 5);
        reply(500, "error");
        tradeTaskService.execNotifyJob(task);
        verify(repository).updateNotifyTaskStatusError(task);
    }

    @Test
    public void blankUrl_isDeliveredWithoutRequest() throws Exception {
        NotifyTaskEntity task = httpTask("", 0);
        tradeTaskService.execNotifyJob(task);
        verify(repository).updateNotifyTaskStatusSuccess(task);
        assertEquals(0, requestCount.get());
    }

    @Test
    public void mq_isPublishedAndDelivered() throws Exception {
        NotifyTaskEntity task = NotifyTaskEntity.builder().teamId("1").uuid("1").notifyCount(0)
                .notifyType(NotifyTypeEnumVO.MQ.getCode()).notifyMQ("topic").parameterJson("{}").build();
        tradeTaskService.execNotifyJob(task);
        verify(publisher).publish("topic", "{}");
        verify(repository).updateNotifyTaskStatusSuccess(task);
    }

    @Test
    public void unreachableUrl_doesNotAffectNextTask() throws Exception {
        NotifyTaskEntity unreachable = httpTask("http://127.0.0.1:" + closedPort() + "/notify", 0);
        NotifyTaskEntity reachable = httpTask(notifyUrl(), 0);
        when(repository.queryUnExecutedNotifyTaskList()).thenReturn(Arrays.asList(unreachable, reachable));
        reply(200, "success");

        tradeTaskService.execNotifyJob();

        assertFalse(Thread.currentThread().isInterrupted());
        assertEquals(1, requestCount.get());
        verify(repository).updateNotifyTaskStatusRetry(same(unreachable));
        verify(repository).updateNotifyTaskStatusSuccess(same(reachable));
    }

    @Test
    public void interruptedWhileLocking_keepsInterruptFlag() throws Exception {
        NotifyTaskEntity task = httpTask(notifyUrl(), 0);
        Thread.currentThread().interrupt();

        tradeTaskService.execNotifyJob(task);

        assertTrue(Thread.currentThread().isInterrupted());
        assertEquals(0, requestCount.get());
        verify(repository).updateNotifyTaskStatusRetry(task);
    }

    private int closedPort() throws Exception {
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            return socket.getLocalPort();
        }
    }

    private void assertDelivered(int status, String body) throws Exception {
        NotifyTaskEntity task = httpTask(notifyUrl(), 0);
        reply(status, body);
        tradeTaskService.execNotifyJob(task);
        verify(repository).updateNotifyTaskStatusSuccess(task);
        verify(repository, never()).updateNotifyTaskStatusRetry(any());
        assertConnectionReleased();
    }

    private void assertRetried(int status, String body) throws Exception {
        NotifyTaskEntity task = httpTask(notifyUrl(), 0);
        reply(status, body);
        tradeTaskService.execNotifyJob(task);
        verify(repository).updateNotifyTaskStatusRetry(task);
        verify(repository, never()).updateNotifyTaskStatusSuccess(any());
        assertConnectionReleased();
    }

    private void assertConnectionReleased() {
        assertEquals(1, requestCount.get());
        assertEquals(connectionPool.connectionCount(), connectionPool.idleConnectionCount());
    }

    private void reply(int status, String body) {
        replyStatus = status;
        replyBody = body;
    }

    private String notifyUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/notify";
    }

    private NotifyTaskEntity httpTask(String url, int notifyCount) {
        return NotifyTaskEntity.builder().teamId("1").uuid("1").notifyCount(notifyCount)
                .notifyType(NotifyTypeEnumVO.HTTP.getCode()).notifyUrl(url).parameterJson("{}").build();
    }

}
