<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, session, setToken } from '@/api'
import { hasDraft } from '@/formDraft'

const route = useRoute()
const router = useRouter()
const username = ref('admin')
const password = ref('')
const busy = ref(false)
const error = ref('')
const shown = ref(false)
/** 大写锁定开着时提醒：密码看不见，最容易错在这里 */
const caps = ref(false)
function watchCaps(e: KeyboardEvent | MouseEvent) {
  // 自动填充触发的键盘事件没有这个方法
  caps.value = !!e.getModifierState?.('CapsLock')
}
const field = ref<HTMLInputElement | null>(null)

// 电脑上用户名已填好，直接输密码；手机不自动弹键盘
onMounted(() => {
  if (window.matchMedia('(hover: hover)').matches) field.value?.focus()
})

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const res = await api<{ token: string; username: string }>('/login', {
      method: 'POST',
      body: { username: username.value, password: password.value },
    })
    setToken(res.token, res.username)
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') && !route.query.redirect.startsWith('//')
    router.replace(redirect ? (route.query.redirect as string) : '/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录失败'
    await nextTick()
    field.value?.select()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="wrap">
    <form class="card" @submit.prevent="submit">
      <p class="brand"><span class="cn">玩集</span> <span class="en">TOYSPACE</span></p>
      <h1>管理台登录</h1>
      <p v-if="session.expired" class="expired" role="status">登录已失效，请重新登录。登录后回到刚才的页面<template v-if="hasDraft()">，没保存的表单会恢复</template>。</p>
      <label class="field">
        <span>用户名</span>
        <input v-model="username" enterkeyhint="next" class="input" autocomplete="username" autocapitalize="off" spellcheck="false" required @input="error = ''" />
      </label>
      <label class="field">
        <span>密码<b v-if="caps" class="caps" aria-hidden="true">大写锁定已打开</b></span>
        <span class="secret">
          <input ref="field" v-model="password" enterkeyhint="go" class="input" :type="shown ? 'text' : 'password'" autocomplete="current-password" autocapitalize="off" spellcheck="false" required @input="error = ''" @keydown="watchCaps" @keyup="watchCaps" @mousedown="watchCaps" @blur="caps = false" />
          <button type="button" class="peek" :aria-pressed="shown" aria-label="显示密码" @click="shown = !shown">{{ shown ? '隐藏' : '显示' }}</button>
        </span>
      </label>
      <span class="visually-hidden" role="status">{{ caps ? '大写锁定已打开' : '' }}</span>
      <p v-if="error" class="error-line" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary" :disabled="busy" :aria-busy="busy">
        {{ busy ? '正在登录' : '登录' }}
      </button>
    </form>
  </main>
</template>

<style scoped>
.wrap {
  display: grid;
  place-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 16px var(--page-x);
  /* 与商城首页同款：贴纸黄 + 网点 */
  background: var(--wall);
}
.card {
  display: grid;
  gap: 16px;
  width: min(380px, 100%);
  padding: 30px;
  border-radius: 18px;
  background: var(--panel);
  box-shadow: 0 30px 50px -28px rgba(22, 26, 58, 0.6);
}
.expired {
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--violet-mist);
  font-size: 0.875rem;
}
.brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: -30px -30px 8px;
  padding: 14px 30px;
  border-radius: 18px 18px 0 0;
  background: var(--bar);
  color: #fff;
}
.brand .cn {
  font-family: var(--font-title);
  font-size: 1.625rem;
  line-height: 1.2;
}
.brand .en {
  font-family: var(--font-figure);
  letter-spacing: 0.04em;
  color: var(--sticker);
}
.caps {
  float: right;
  color: var(--danger);
}
.secret {
  position: relative;
  display: block;
}
.secret .input {
  width: 100%;
  padding-right: 60px;
}
.peek {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  min-width: 56px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: var(--violet);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
}
.btn {
  height: 46px;
}
/* 手机横屏：两个输入框并排，登录按钮不用滚动就能点到 */
@media (max-height: 500px) and (min-width: 560px) {
  .card {
    grid-template-columns: 1fr 1fr;
    gap: 12px 16px;
    width: min(560px, 100%);
    padding: 20px 30px;
  }
  .brand {
    margin: -20px -30px 0;
    padding-block: 8px;
  }
  .brand,
  h1,
  .error-line,
  .btn {
    grid-column: 1 / -1;
  }
}
</style>
