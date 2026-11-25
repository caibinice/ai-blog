<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useHead } from '@unhead/vue'
import AuthModal from './components/AuthModal.vue'
import BackToTop from './components/BackToTop.vue'
import SiteHeader from './components/SiteHeader.vue'
import SiteFooter from './components/SiteFooter.vue'
import { ensureAuthLoaded } from './lib/useBlogAuth'
import { useLocale } from './lib/useLocale'

const { t } = useLocale()
useHead(computed(() => ({ title: t.value.tabBrand })))
onMounted(() => {
  void ensureAuthLoaded()
})
</script>

<template>
  <div class="site-shell">
    <a class="skip-link" href="#main-content">{{ t.skipToContent }}</a>
    <SiteHeader />
    <main id="main-content">
      <RouterView v-slot="{ Component, route }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="route.fullPath" />
        </Transition>
      </RouterView>
    </main>
    <BackToTop />
    <SiteFooter />
    <AuthModal />
  </div>
</template>
