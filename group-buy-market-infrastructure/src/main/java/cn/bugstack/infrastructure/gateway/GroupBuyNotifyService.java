package cn.bugstack.infrastructure.gateway;

import cn.bugstack.types.enums.NotifyTaskHTTPEnumVO;
import cn.bugstack.types.enums.ResponseCode;
import cn.bugstack.types.exception.AppException;
import com.alibaba.fastjson2.JSON;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import okhttp3.*;
import org.springframework.stereotype.Service;

import javax.annotation.Resource;
import java.util.Map;

/**
 * @author Fuzhengwei bugstack.cn @小傅哥
 * @description 拼团回调服务
 * @create 2025-01-31 09:12
 */
@Slf4j
@Service
public class GroupBuyNotifyService {

    @Resource
    private OkHttpClient okHttpClient;

    /**
     * 执行 HTTP 回调
     *
     * @return 2xx 时返回接收方的响应内容；非 2xx 时返回 error
     */
    public String groupBuyNotify(String apiUrl, String notifyRequestDTOJSON) throws Exception {
        try {
            // 1. 构建参数
            MediaType mediaType = MediaType.parse("application/json");
            RequestBody body = RequestBody.create(mediaType, notifyRequestDTOJSON);
            Request request = new Request.Builder()
                    .url(apiUrl)
                    .post(body)
                    .addHeader("content-type", "application/json")
                    .build();

            // 2. 调用接口；try-with-resources 确保响应体关闭，连接归还连接池
            try (Response response = okHttpClient.newCall(request).execute()) {
                String result = response.body().string();

                // 3. 非 2xx 一律视为回调失败，不采信响应内容
                if (!response.isSuccessful()) {
                    log.warn("拼团回调 HTTP 状态码异常 {} code:{} result:{}", apiUrl, response.code(), result);
                    return NotifyTaskHTTPEnumVO.ERROR.getCode();
                }

                return result;
            }
        } catch (Exception e) {
            log.error("拼团回调 HTTP 接口服务异常 {}", apiUrl, e);
            throw new AppException(ResponseCode.HTTP_EXCEPTION);
        }
    }

}
