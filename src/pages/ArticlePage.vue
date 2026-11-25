<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowUpRight, Clock3, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next'
import MarkdownIt from 'markdown-it'
import { useHead } from '@unhead/vue'
import { getArticle } from '../lib/articles'
import { localizedPath } from '../lib/i18n'
import { useBlogAuth } from '../lib/useBlogAuth'
import { useLocale } from '../lib/useLocale'

const props = defineProps<{ slug: string }>()
const { locale, t } = useLocale()
const { authenticated, openAuthModal, ensureAuthLoaded } = useBlogAuth()
const article = computed(() => getArticle(locale.value, props.slug))

const lightbox = ref<{ src: string; alt: string; scale: number } | null>(null)

function toPreviewPath(src: string): string {
  const match = src.match(/^\/images\/(.+)\.[^.\/]+$/)
  if (!match) return src
  return `/images-preview/${match[1]}.jpg`
}

function toProtectedPath(src: string): string {
  if (!src.startsWith('/images/')) return src
  return `/api/blog/media/${src.slice('/images/'.length)}`
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: true })
md.renderer.rules.table_open = () => (
  `<div class="article-table-wrap" role="region" aria-label="${md.utils.escapeHtml(t.value.articleTable)}" tabindex="0"><table>`
)
md.renderer.rules.table_close = () => '</table></div>'
const defaultLinkOpen = md.renderer.rules.link_open
md.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index].attrSet('target', '_blank')
  tokens[index].attrSet('rel', 'noopener noreferrer')
  return defaultLinkOpen
    ? defaultLinkOpen(tokens, index, options, env, self)
    : self.renderToken(tokens, index, options)
}
const defaultImage = md.renderer.rules.image
md.renderer.rules.image = (tokens, index, options, env, self) => {
  const token = tokens[index]
  const src = token.attrGet('src') || ''
  const alt = token.content || ''
  if (!src.startsWith('/images/')) {
    return defaultImage
      ? defaultImage(tokens, index, options, env, self)
      : self.renderToken(tokens, index, options)
  }
  const safeAlt = md.utils.escapeHtml(alt)
  if (!authenticated.value) {
    const safePreview = md.utils.escapeHtml(toPreviewPath(src))
    const safeAction = md.utils.escapeHtml(t.value.mediaLockedAction)
    const safeHint = md.utils.escapeHtml(t.value.mediaLockedHint)
    return (
      `<span class="article-media-card is-locked" data-media-locked="1" data-media-alt="${safeAlt}" role="button" tabindex="0" aria-label="${safeAction}">` +
      `<img src="${safePreview}" alt="${safeAlt}" loading="lazy" />` +
      `<span class="media-lock-overlay">` +
      `<span class="media-lock-pill">${safeAction}</span>` +
      `<span class="media-lock-hint">${safeHint}</span>` +
      `</span>` +
      `</span>`
    )
  }
  const safeHd = md.utils.escapeHtml(toProtectedPath(src))
  const safeZoom = md.utils.escapeHtml(t.value.mediaZoomHint)
  return (
    `<span class="article-media-card is-unlocked" data-media-hd="${safeHd}" data-media-alt="${safeAlt}" role="button" tabindex="0" aria-label="${safeZoom}">` +
    `<img src="${safeHd}" alt="${safeAlt}" loading="lazy" />` +
    `<span class="media-zoom-pill">${safeZoom}</span>` +
    `</span>`
  )
}

const rendered = computed(() => {
  if (!article.value) return ''
  void authenticated.value
  void t.value
  return md.render(article.value.body)
})

function handleMediaTrigger(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const card = target.closest('.article-media-card')
  if (!card) return
  if (card.getAttribute('data-media-locked') === '1') {
    openAuthModal('login')
    return
  }
  const hd = card.getAttribute('data-media-hd')
  if (hd) {
    lightbox.value = {
      src: hd,
      alt: card.getAttribute('data-media-alt') || '',
      scale: 1,
    }
  }
}

function handleProseKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    const target = event.target
    if (target instanceof Element && target.closest('.article-media-card')) {
      event.preventDefault()
      handleMediaTrigger(target)
    }
  }
}

function handleMediaError(event: Event) {
  if (authenticated.value && event.target instanceof HTMLImageElement) {
    if (event.target.getAttribute('src')?.startsWith('/api/blog/media/')) {
      void ensureAuthLoaded(true)
    }
  }
}

function adjustZoom(delta: number) {
  if (!lightbox.value) return
  const next = Math.min(2.75, Math.max(0.75, Number((lightbox.value.scale + delta).toFixed(2))))
  lightbox.value = { ...lightbox.value, scale: next }
}

function resetZoom() {
  if (!lightbox.value) return
  lightbox.value = { ...lightbox.value, scale: 1 }
}

function closeLightbox() {
  lightbox.value = null
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && lightbox.value) {
    closeLightbox()
  }
}

watch(lightbox, (val) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = val ? 'hidden' : ''
  }
})

watch(() => props.slug, () => {
  lightbox.value = null
})

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

useHead(computed(() => ({
  meta: article.value ? [
    { name: 'description', content: article.value.excerpt },
    { property: 'og:title', content: article.value.title },
    { property: 'og:description', content: article.value.excerpt },
    { property: 'og:type', content: 'article' },
    { property: 'article:published_time', content: article.value.date },
    { property: 'og:image', content: '/og.png' },
  ] : [],
})))
</script>

<template>
  <article v-if="article" class="article-page section-shell">
    <RouterLink class="back-link" :to="localizedPath(locale, '/articles')"><ArrowLeft :size="17" /> {{ t.back }}</RouterLink>
    <header class="article-header">
      <div class="tag-row">
        <span v-for="tag in article.tags" :key="tag">{{ tag }}</span>
      </div>
      <h1>{{ article.title }}</h1>
      <p>{{ article.excerpt }}</p>
      <div class="article-meta article-meta-large">
        <time :datetime="article.date">{{ t.published }} {{ article.date }}</time>
        <span><Clock3 :size="15" /> {{ article.readingMinutes }} {{ t.readingTime }}</span>
      </div>
    </header>
    <div
      class="article-prose glass-panel"
      v-html="rendered"
      @click="handleMediaTrigger($event.target)"
      @keydown="handleProseKeydown"
      @error.capture="handleMediaError"
    />
    <a v-if="article.projectPath" class="project-cta glass-panel" :href="article.projectPath" target="_blank" rel="noopener noreferrer">
      <span>{{ t.viewProject }}</span>
      <ArrowUpRight :size="20" />
    </a>

    <Transition name="popover">
      <div
        v-if="lightbox"
        class="lightbox-backdrop"
        role="dialog"
        aria-modal="true"
        :aria-label="lightbox.alt || t.mediaZoomHint"
        @click.self="closeLightbox"
      >
        <div class="lightbox-dialog glass-panel">
          <div class="lightbox-toolbar">
            <span class="lightbox-caption">{{ lightbox.alt }}</span>
            <div class="lightbox-controls">
              <button class="icon-button" type="button" :aria-label="t.mediaZoomOut" @click="adjustZoom(-0.35)">
                <ZoomOut :size="17" />
              </button>
              <button class="icon-button" type="button" :aria-label="t.mediaZoomReset" @click="resetZoom">
                <RotateCcw :size="16" />
              </button>
              <button class="icon-button" type="button" :aria-label="t.mediaZoomIn" @click="adjustZoom(0.35)">
                <ZoomIn :size="17" />
              </button>
              <span class="lightbox-scale">{{ Math.round(lightbox.scale * 100) }}%</span>
              <button class="icon-button" type="button" :aria-label="t.mediaLightboxClose" @click="closeLightbox">
                <X :size="18" />
              </button>
            </div>
          </div>
          <div class="lightbox-stage" @click.self="closeLightbox">
            <img
              :src="lightbox.src"
              :alt="lightbox.alt"
              :style="{ width: `${lightbox.scale * 100}%` }"
            />
          </div>
        </div>
      </div>
    </Transition>
  </article>
  <section v-else class="page-section section-shell">
    <h1>{{ t.articleNotFound }}</h1>
  </section>
</template>
