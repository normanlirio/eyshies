import { Trend, Rate } from 'k6/metrics'

export const pageTtfb = new Trend('page_ttfb', true)
export const pageDomReady = new Trend('page_dom_ready', true)
export const pageLoadComplete = new Trend('page_load_complete', true)
export const pageFcp = new Trend('page_fcp', true)
export const pageLcp = new Trend('page_lcp', true)
export const pageRenderTime = new Trend('page_render_time', true)
export const pageTransferKb = new Trend('page_transfer_kb')
export const pageRequestCount = new Trend('page_request_count')
export const journeyClickToReady = new Trend('journey_click_to_ready', true)
export const pageErrors = new Rate('page_errors')

export const pageTimeToContent = new Trend('page_time_to_content', true)
export const pageBlockingTime = new Trend('page_blocking_time', true)
export const pageLongTasks = new Trend('page_long_tasks')
export const pageInteractionLatency = new Trend('page_interaction_latency', true)
