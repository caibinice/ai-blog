import MarkdownIt from 'markdown-it'
import { describe, expect, it } from 'vitest'
import { articleMeta, articlePageCount, getArticle, listArticlePage, listArticles } from './articles'
import { copy, localizedPath, type Locale } from './i18n'
import { projects } from './projects'

const publicImageModules = import.meta.glob('../../public/images/**/*', {
  query: '?url',
  import: 'default',
})

describe('localized static content', () => {
  const locales: Locale[] = ['zh', 'en', 'ja']

  it.each(locales)('ships every registered article in %s', (locale) => {
    const articles = listArticles(locale)
    expect(articles).toHaveLength(articleMeta.length)
    expect(articles.map(({ slug }) => slug)).toEqual(articleMeta.map(({ slug }) => slug))
    expect(articles.every(({ title, excerpt, body }) => title && excerpt && body.length > 500)).toBe(true)
  })

  it.each(locales)('builds deterministic static article pages in %s', (locale) => {
    expect(articlePageCount()).toBe(3)
    expect(listArticlePage(locale, 1)).toHaveLength(6)
    expect(listArticlePage(locale, 1)[0].slug).toBe('ai-digital-man-memory-refactoring')
    expect(listArticlePage(locale, 1)[1].slug).toBe('ai-digital-man-companion-architecture')
    expect(listArticlePage(locale, 2).map(({ slug }) => slug)).toEqual([
      '3d-smart-parking-engineering',
      'sub2api-enterprise-ai-gateway',
      'enterprise-rag-knowledge-engineering',
      'multi-branch-feature-migration',
      'enterprise-ai-cockpit',
      'llm-sentiment-walk-forward',
    ])
    expect(listArticlePage(locale, 3).map(({ slug }) => slug)).toEqual([
      'cross-border-trends',
      'trust-the-backtest',
      'ai-quant-system',
    ])
  })

  it('keeps the requested writing dates and cockpit case links', () => {
    expect(getArticle('zh', 'agent-workflow-orchestration')?.date).toBe('2026-10-06')
    expect(getArticle('zh', 'agent-node-monitoring-replay')?.date).toBe('2026-10-15')
    expect(getArticle('zh', 'electronics-factory-asrs-logistics-architecture')?.date).toBe('2026-11-24')
    expect(getArticle('zh', 'ai-digital-man-companion-architecture')?.date).toBe('2026-12-24')
    expect(getArticle('zh', 'ai-digital-man-memory-refactoring')?.date).toBe('2027-01-15')
    for (const locale of locales) {
      for (const slug of ['agent-workflow-orchestration', 'agent-node-monitoring-replay']) {
        expect(getArticle(locale, slug)?.body).toContain('/smartCockpit/workflow')
        expect(getArticle(locale, slug)?.body).toContain('/images/cockpit-agent-')
      }
    }
  })

  it('keeps the electronics factory AS/RS article sanitized and well-formed across locales', () => {
    const forbidden = [
      '星宇', '常州', '赛意', 'Infor', 'Oracle', '雨阳', '海康', 'Hikvision', '东杰', 'Dongjie',
      'xy_wms', 'WMWHSE', 'C_WES_TASK', 'C_MES_KX', 'C_PLC_ADDRESS', 'SP_BATCH_MOVE_FAST',
      '172.16.', '车灯', '电子二厂', '电子二工厂',
    ]
    for (const locale of locales) {
      const article = getArticle(locale, 'electronics-factory-asrs-logistics-architecture')!
      expect(article.title).not.toMatch(/[:：]/)
      expect(article.body).toContain('/images/asrs-cross-floor-physical-relay.png')
      expect(article.body).toContain('https://zhuanlan.zhihu.com/p/16348697196')
      for (const term of forbidden) {
        expect(article.body.toLowerCase()).not.toContain(term.toLowerCase())
        expect(article.title.toLowerCase()).not.toContain(term.toLowerCase())
      }
    }
  })

  it('keeps both AI digital human articles sanitized from personal cities and internal code paths', () => {
    const forbidden = [
      '苏州', '常州', '无锡', '高邮湖', '镇江', '扬州',
      'Suzhou', 'Changzhou', 'Wuxi', 'Gaoyou', '蘇州', '常州',
      'server/app/', 'web/src/', 'E:\\codes\\', 'ledger.py', 'CompanionView.vue', 'AdminView.vue', 'SOUL.md',
    ]
    for (const locale of locales) {
      for (const slug of ['ai-digital-man-companion-architecture', 'ai-digital-man-memory-refactoring']) {
        const article = getArticle(locale, slug)!
        expect(article.title).not.toMatch(/[:：]/)
        for (const term of forbidden) {
          expect(article.body.toLowerCase(), `${locale}/${slug} leaked ${term}`).not.toContain(term.toLowerCase())
          expect(article.title.toLowerCase(), `${locale}/${slug} title leaked ${term}`).not.toContain(term.toLowerCase())
        }
      }
    }
  })

  it('keeps project navigation in every translated article', () => {
    for (const locale of locales) {
      for (const meta of articleMeta.filter(({ projectPath }) => projectPath)) {
        expect(getArticle(locale, meta.slug)?.body).toContain(meta.projectPath)
      }
    }
  })

  it('describes the complete cockpit graph before the two deep dives', () => {
    for (const locale of locales) {
      const workflow = getArticle(locale, 'agent-workflow-orchestration')!.body
      expect(workflow).toContain('/images/cockpit-agent-overview.png')
      for (const term of ['ReplaceStrategy', 'tool_plan', 'tool_execute', 'multi_plan', 'multi_review']) {
        expect(workflow).toContain(term)
      }
      const monitoring = getArticle(locale, 'agent-node-monitoring-replay')!.body
      for (const term of ['vision', 'retrieve', 'requery', 'report_mcp', 'human_reply', 'run.resumed']) {
        expect(monitoring).toContain(term)
      }
    }
  })

  it('keeps article titles, markdown fences, math formatting, and diagrams clean across locales', () => {
    const md = new MarkdownIt({ html: false, linkify: true, typographer: true })
    for (const locale of locales) {
      for (const article of listArticles(locale)) {
        expect(article.title, `${locale}/${article.slug} title contains colon`).not.toMatch(/[:：]/)
        expect(article.body, `${locale}/${article.slug} still has raw math block`).not.toMatch(/```\s*math/i)
        expect(article.body, `${locale}/${article.slug} still has raw LaTeX backtick`).not.toContain('$`')
        expect(article.body, `${locale}/${article.slug} still has raw $T$ or $t$`).not.toMatch(/\$(?:T|T\+1|t|available_at)\$/)
        const fenceCount = article.body.split('\n').filter((line) => line.trim().startsWith('```')).length
        expect(fenceCount % 2, `${locale}/${article.slug} has unbalanced code fences`).toBe(0)
        const renderedText = md.render(article.body)
          .replace(/<pre[\s\S]*?<\/pre>/g, '')
          .replace(/<code[\s\S]*?<\/code>/g, '')
        expect(renderedText, `${locale}/${article.slug} has unrendered ** bold syntax`).not.toContain('**')
        const images = [...article.body.matchAll(/!\[[^\]]*\]\((\/images\/[^)\s]+)\)/g)]
        expect(images.length, `${locale}/${article.slug} needs at least 2 diagrams`).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('ships all project and article images directly in public/images without login gating', () => {
    const publicSet = new Set(
      Object.keys(publicImageModules).map((p) => p.replace('../../public/images/', '')),
    )

    for (const project of projects) {
      const rel = project.image.replace(/^\/images\//, '')
      expect(publicSet.has(rel), `Missing project cover in public/images: ${rel}`).toBe(true)
    }

    const referencedImages = new Set<string>()
    for (const locale of locales) {
      for (const article of listArticles(locale)) {
        for (const match of article.body.matchAll(/!\[[^\]]*\]\((\/images\/[^)\s]+)\)/g)) {
          referencedImages.add(match[1].replace(/^\/images\//, ''))
        }
      }
    }
    expect(referencedImages.size).toBeGreaterThanOrEqual(53)

    for (const rel of referencedImages) {
      expect(publicSet.has(rel), `Missing public article image: ${rel}`).toBe(true)
    }
  })

  it('builds shareable locale paths', () => {
    expect(localizedPath('zh', '/articles')).toBe('/articles')
    expect(localizedPath('en', '/articles')).toBe('/en/articles')
    expect(localizedPath('ja', '/articles')).toBe('/ja/articles')
  })

  it('keeps the complete interface copy aligned across languages', () => {
    const keys = Object.keys(copy.zh).sort()
    expect(Object.keys(copy.en).sort()).toEqual(keys)
    expect(Object.keys(copy.ja).sort()).toEqual(keys)
    expect(JSON.stringify(copy)).not.toMatch(/tokyo/i)
    expect(new Set([copy.zh.writingBody, copy.en.writingBody, copy.ja.writingBody]).size).toBe(3)
    expect(new Set([copy.zh.footerTagline, copy.en.footerTagline, copy.ja.footerTagline]).size).toBe(3)
  })

  it('keeps Fish as the visible name and localizes only the browser tab brand', () => {
    expect([copy.zh.brand, copy.en.brand, copy.ja.brand]).toEqual(['Fish', 'Fish', 'Fish'])
    expect([copy.zh.tabBrand, copy.en.tabBrand, copy.ja.tabBrand]).toEqual(['鱼非鱼', 'Fish', 'Fish'])
  })
})
