import { APIRequestContext, expect, request } from '@playwright/test'
import { envConfig } from '../config/environment.config'

export class ApiHelper {
  private requestContext: APIRequestContext | null = null

  // PRIVATE INSTANCE METHODS

  private ensureInitialized(): APIRequestContext {
    if (!this.requestContext) throw new Error('API request context not initialized')
    return this.requestContext
  }

  private async executeInstanceRequest(
    requestFn: (context: APIRequestContext) => Promise<any>,
    parseAs: 'json' | 'text' = 'json'
  ): Promise<any> {
    const context = this.ensureInitialized()
    const response = await requestFn(context)
    return {
      status: response.status(),
      body: parseAs === 'json' ? await response.json() : await response.text(),
      headers: response.headers(),
    }
  }

  // PRIVATE STATIC METHODS

  private static async createContext(baseUrl: string): Promise<APIRequestContext> {
    return request.newContext({
      baseURL: baseUrl,
      timeout: process.env.CI ? 60000 : 30000,
    })
  }

  private static async parseResponse(response: any): Promise<any> {
    const contentType = response.headers()['content-type'] || ''
    return contentType.includes('application/json')
      ? response.json()
      : response.text()
  }

  private static async executeRequest(
    baseUrl: string,
    requestFn: (context: APIRequestContext) => Promise<any>
  ) {
    const context = await ApiHelper.createContext(baseUrl)
    try {
      const response = await requestFn(context)
      const body = await ApiHelper.parseResponse(response)
      return { status: response.status(), body, headers: response.headers() }
    } finally {
      await context.dispose()
    }
  }

  // PUBLIC INSTANCE METHODS

  async init(): Promise<void> {
    const config = envConfig.getConfig()
    this.requestContext = await request.newContext({
      baseURL: config.api.baseUrl,
      extraHTTPHeaders: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.api.apiKey}`,
      },
    })
  }

  async dispose(): Promise<void> {
    if (this.requestContext) {
      await this.requestContext.dispose()
    }
  }

  async get(endpoint: string, params?: Record<string, any>): Promise<any> {
    return this.executeInstanceRequest((ctx) => ctx.get(endpoint, { params }))
  }

  async post(endpoint: string, data: any): Promise<any> {
    return this.executeInstanceRequest((ctx) =>
      ctx.post(endpoint, { data: JSON.stringify(data) })
    )
  }

  async put(endpoint: string, data: any): Promise<any> {
    return this.executeInstanceRequest((ctx) =>
      ctx.put(endpoint, { data: JSON.stringify(data) })
    )
  }

  async patch(endpoint: string, data: any): Promise<any> {
    return this.executeInstanceRequest((ctx) =>
      ctx.patch(endpoint, { data: JSON.stringify(data) })
    )
  }

  async delete(endpoint: string): Promise<any> {
    return this.executeInstanceRequest((ctx) => ctx.delete(endpoint), 'text')
  }

  // PUBLIC STATIC METHODS

  static async createSharedContext(
    baseUrl: string,
    timeout = 60000,
    extraHeaders?: Record<string, string>
  ): Promise<APIRequestContext> {
    return request.newContext({
      baseURL: baseUrl,
      timeout,
      ...(extraHeaders ? { extraHTTPHeaders: extraHeaders } : {}),
    })
  }

  static async rawPostWithSharedContext(
    context: APIRequestContext,
    endpoint: string,
    body?: Record<string, any>,
    params?: Record<string, any>
  ) {
    const response = await context.post(endpoint, { data: body, params })
    const responseBody = await ApiHelper.parseResponse(response)
    return { status: response.status(), body: responseBody, headers: response.headers() }
  }

  static async rawGet(baseUrl: string, endpoint: string, params?: Record<string, any>) {
    return ApiHelper.executeRequest(baseUrl, (ctx) => ctx.get(endpoint, { params }))
  }

  static async rawPost(baseUrl: string, endpoint: string, body?: Record<string, any>, params?: Record<string, any>) {
    return ApiHelper.executeRequest(baseUrl, (ctx) => ctx.post(endpoint, { data: body, params }))
  }

  static async rawPut(baseUrl: string, endpoint: string, body?: Record<string, any>, params?: Record<string, any>) {
    return ApiHelper.executeRequest(baseUrl, (ctx) => ctx.put(endpoint, { data: body, params }))
  }

  static async rawDelete(baseUrl: string, endpoint: string, params?: Record<string, any>) {
    return ApiHelper.executeRequest(baseUrl, (ctx) => ctx.delete(endpoint, { params }))
  }
}