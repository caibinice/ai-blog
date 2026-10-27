import type { Locale } from './i18n'

export interface ProjectCard {
  key: string
  title: Record<Locale, string>
  description: Record<Locale, string>
  path: string
  image: string
  stack: string[]
  accent: string
}

export const projects: ProjectCard[] = [
  {
    key: 'parking',
    title: { zh: '智慧停车数字孪生', en: '3D Smart Parking', ja: 'スマート駐車場デジタルツイン' },
    description: {
      zh: '基于 Babylon.js 的全屏园区三维场景，按需展开车位占用、路线导览、告警工单与经营统计，支持桌面端与手机横屏触控操作。',
      en: 'A fullscreen Babylon.js 3D campus with on-demand overlays for bay occupancy, route guidance, alert work orders, and operations analytics across desktop and mobile.',
      ja: 'Babylon.jsによる全画面3D園区シーン。空き状況、経路案内、アラート作業票、運営集計をオーバーレイで表示し、PCとスマホ横画面のタッチ操作に対応。',
    },
    path: '/smartParking/',
    image: '/images/project-parking.png',
    stack: ['Angular', 'Babylon.js', 'WebGPU', 'glTF'],
    accent: '#14b8a6',
  },
  {
    key: 'quant',
    title: { zh: 'AI 量化研究舱', en: 'AI Quant Research Cockpit', ja: 'AIクオンツ研究コックピット' },
    description: {
      zh: '整合行情、财报披露时点、新闻情绪、因子计算与滚动回测，支持按时间线核对每次信号依据与交易成本影响。',
      en: 'Combines market data, point-in-time financials, news sentiment, factor computation, and walk-forward backtests with timeline-level signal and cost checks.',
      ja: '市場データ、開示時点ベースの財務情報、ニュース感情、ファクター計算、ウォークフォワード検証を統合し、シグナル根拠と取引コストを時系列で確認可能。',
    },
    path: '/quant/',
    image: '/images/project-quant.png',
    stack: ['React', 'FastAPI', 'MySQL', 'DeepSeek'],
    accent: '#6d5dfc',
  },
  {
    key: 'crossborder',
    title: { zh: '跨境电商趋势报告', en: 'Cross-border Trend Report', ja: '越境ECトレンドレポート' },
    description: {
      zh: '汇总多平台商品数据、搜索热度与汇率变化，统一归并品类口径并测算履约毛利，生成可核查来源的选品日报。',
      en: 'Aggregates multi-source product listings, search interest, and exchange rates to normalize categories, estimate fulfillment margins, and produce source-linked daily reports.',
      ja: '複数サイトの商品情報、検索動向、為替を集約し、カテゴリ基準の統一とフルフィルメント粗利の試算を行って出典付きの日次レポートを生成。',
    },
    path: '/crossBorderTrend/',
    image: '/images/project-crossborder.png',
    stack: ['Vue', 'Spring Boot', 'MySQL', 'DeepSeek'],
    accent: '#0ea5a0',
  },
  {
    key: 'cockpit',
    title: { zh: '企业智能座舱', en: 'Enterprise AI Cockpit', ja: 'エンタープライズAIコックピット' },
    description: {
      zh: '集成混合知识检索、MCP 报表查询、状态图工作流与节点执行回放，在同一工作台完成带引用来源的业务问答与链路核查。',
      en: 'Integrates hybrid knowledge retrieval, MCP report queries, state-graph workflows, and node execution replay for source-cited Q&A and trace inspection.',
      ja: 'ハイブリッド知識検索、MCPレポート照会、状態グラフによるワークフロー制御、ノード実行リプレイを備え、根拠付きの業務Q&Aと実行履歴の確認を一画面で実現。',
    },
    path: '/smartCockpit/',
    image: '/images/project-cockpit.png',
    stack: ['Vue', 'WebFlux', 'Spring AI', 'pgvector'],
    accent: '#ec4899',
  },
]
