<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { Lock, X } from 'lucide-vue-next'
import { useBlogAuth } from '../lib/useBlogAuth'
import { useLocale } from '../lib/useLocale'

const { t } = useLocale()
const { modalOpen, modalMode, submitting, error, closeAuthModal, setModalMode, login, register } = useBlogAuth()

const form = reactive({
  email: '',
  displayName: '',
  password: '',
  website: '',
})

watch(modalOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = open ? 'hidden' : ''
  if (!open) {
    form.password = ''
    form.website = ''
  }
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && modalOpen.value) {
    closeAuthModal()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

async function handleSubmit() {
  if (modalMode.value === 'login') {
    await login(form.email, form.password, t.value.authFailed)
  } else {
    await register(form.email, form.displayName, form.password, form.website, t.value.authFailed)
  }
}
</script>

<template>
  <Transition name="popover">
    <div v-if="modalOpen" class="auth-backdrop" role="dialog" aria-modal="true" :aria-label="modalMode === 'login' ? t.authModalTitleLogin : t.authModalTitleRegister" @click.self="closeAuthModal">
      <div class="auth-modal glass-panel">
        <div class="auth-modal-head">
          <span class="auth-modal-icon" aria-hidden="true"><Lock :size="18" /></span>
          <button class="icon-button" type="button" :aria-label="t.authClose" @click="closeAuthModal">
            <X :size="18" />
          </button>
        </div>

        <h2>{{ modalMode === 'login' ? t.authModalTitleLogin : t.authModalTitleRegister }}</h2>
        <p class="auth-modal-sub">{{ t.authModalSubtitle }}</p>

        <form class="auth-form" @submit.prevent="handleSubmit">
          <label>
            <span>{{ t.authEmail }}</span>
            <input v-model.trim="form.email" type="email" required maxlength="254" autocomplete="email" />
          </label>

          <label v-if="modalMode === 'register'">
            <span>{{ t.authDisplayName }}</span>
            <input v-model.trim="form.displayName" maxlength="40" autocomplete="nickname" />
          </label>

          <label>
            <span>{{ t.authPassword }}</span>
            <input
              v-model="form.password"
              type="password"
              required
              :minlength="modalMode === 'register' ? 8 : 1"
              maxlength="128"
              :placeholder="modalMode === 'register' ? t.authPasswordHint : ''"
              :autocomplete="modalMode === 'login' ? 'current-password' : 'new-password'"
            />
          </label>

          <label class="honeypot" aria-hidden="true">
            Website
            <input v-model="form.website" tabindex="-1" autocomplete="off" />
          </label>

          <p v-if="error" class="form-error">{{ error }}</p>

          <div class="auth-form-actions">
            <button class="primary-button" type="submit" :disabled="submitting">
              {{ submitting ? t.authSubmitting : (modalMode === 'login' ? t.authSignIn : t.authSignUp) }}
            </button>
            <button
              class="auth-switch-button"
              type="button"
              @click="setModalMode(modalMode === 'login' ? 'register' : 'login')"
            >
              {{ modalMode === 'login' ? t.authSwitchToRegister : t.authSwitchToLogin }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Transition>
</template>
