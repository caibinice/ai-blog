import type { Locale } from './i18n'

export interface ArticleMeta {
  slug: string
  date: string
  tags: string[]
  projectPath?: string
}

export interface Article extends ArticleMeta {
  title: string
  excerpt: string
  body: string
  readingMinutes: number
}

export const ARTICLES_PER_PAGE = 6

export const articleMeta: ArticleMeta[] = [
  { slug: 'ai-quant-system', date: '2025-06-18', tags: ['AI', 'Quant', 'FastAPI'], projectPath: '/quant/' },
  { slug: 'trust-the-backtest', date: '2025-09-06', tags: ['Backtest', 'Learning', 'Risk'] },
  { slug: 'cross-border-trends', date: '2025-11-22', tags: ['Commerce', 'Data', 'Spring'], projectPath: '/crossBorderTrend/' },
  { slug: 'llm-sentiment-walk-forward', date: '2026-02-14', tags: ['LLM', 'Sentiment', 'Walk-forward'], projectPath: '/quant/' },
  { slug: 'enterprise-ai-cockpit', date: '2026-05-02', tags: ['RAG', 'Spring AI', 'pgvector'], projectPath: '/smartCockpit/' },
  { slug: 'multi-branch-feature-migration', date: '2026-07-15', tags: ['Git', 'Cherry-pick', 'Deployment'] },
  { slug: 'enterprise-rag-knowledge-engineering', date: '2026-08-18', tags: ['RAG', 'Hybrid Search', 'MCP', 'Knowledge Engineering'], projectPath: '/smartCockpit/' },
  { slug: 'sub2api-enterprise-ai-gateway', date: '2026-08-23', tags: ['AI Gateway', 'Sub2API', 'Go', 'Redis', 'Architecture'] },
  { slug: '3d-smart-parking-engineering', date: '2026-10-01', tags: ['3D', 'Babylon.js', 'WebGPU', 'Performance', 'Mobile'], projectPath: '/smartParking/' },
  { slug: 'parking-agent-operations', date: '2026-10-04', tags: ['AI Agent', 'AG-UI', 'Data Engineering', '3D', 'RAG'], projectPath: '/smartParking/' },
  { slug: 'agent-workflow-orchestration', date: '2026-10-06', tags: ['AI Agent', 'Graph', 'Spring AI Alibaba', 'Tool Calling'], projectPath: '/smartCockpit/workflow' },
  { slug: 'agent-node-monitoring-replay', date: '2026-10-15', tags: ['AI Agent', 'Observability', 'SSE', 'Replay'], projectPath: '/smartCockpit/workflow' },
  { slug: 'electronics-factory-asrs-logistics-architecture', date: '2026-11-24', tags: ['Architecture', 'WMS', 'WES', 'Automation', 'Hardware'] },
  { slug: 'ai-digital-man-companion-architecture', date: '2026-12-24', tags: ['AI Agent', 'Architecture', 'Digital Human', 'Multimodal', 'Harness'] },
  { slug: 'ai-digital-man-memory-refactoring', date: '2027-01-15', tags: ['AI Agent', 'Memory', 'RAG', 'Context Engineering', 'Digital Human'] },
]

const modules = import.meta.glob('../content/**/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

function parseDocument(raw: string) {
  const normalized = raw.replace(/\r\n/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new Error('Invalid article front matter')
  const header = Object.fromEntries(
    match[1].split('\n').map((line) => {
      const index = line.indexOf(':')
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()]
    }),
  )
  return { title: header.title, excerpt: header.excerpt, body: match[2].trim() }
}

export function getArticle(locale: Locale, slug: string): Article | undefined {
  const meta = articleMeta.find((item) => item.slug === slug)
  if (!meta) return undefined
  const entry = Object.entries(modules).find(([path]) => path.endsWith(`/${locale}/${slug}.md`))
  if (!entry) return undefined
  const document = parseDocument(entry[1])
  const isCjk = locale === 'zh' || locale === 'ja'
  const wordCount = isCjk
    ? document.body.replace(/\s/g, '').length
    : document.body.split(/\s+/).length
  return { ...meta, ...document, readingMinutes: Math.max(4, Math.ceil(wordCount / (isCjk ? 420 : 220))) }
}

export function listArticles(locale: Locale): Article[] {
  return articleMeta.map((item) => getArticle(locale, item.slug)).filter((item): item is Article => Boolean(item))
}

export function articlePageCount(): number {
  return Math.max(1, Math.ceil(articleMeta.length / ARTICLES_PER_PAGE))
}

export function listArticlePage(locale: Locale, page: number): Article[] {
  const normalizedPage = Math.min(articlePageCount(), Math.max(1, Math.trunc(page) || 1))
  const start = (normalizedPage - 1) * ARTICLES_PER_PAGE
  return listArticles(locale).slice().reverse().slice(start, start + ARTICLES_PER_PAGE)
}
