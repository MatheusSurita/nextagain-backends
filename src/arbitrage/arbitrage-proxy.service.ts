import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

interface ProxyRequestOptions {
  endpoint: string;
  params?: Record<string, string>;
  timeout?: number;
}

@Injectable()
export class ArbitrageProxyService {
  private readonly logger = new Logger(ArbitrageProxyService.name);
  private readonly baseUrl = 'http://localhost:3000/arbitrage';

  async proxyToArbitrageEndpoint(options: ProxyRequestOptions) {
    const { endpoint, params = {}, timeout = 15000 } = options;

    try {
      // Construir URL com query params
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value) searchParams.append(key, value);
      });

      const url = `${this.baseUrl}/${endpoint}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;

      this.logger.log(`Proxying request to: ${url}`);

      // Fazer requisição
      const response = await axios.get(url, {
        timeout,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      });

      return {
        success: true,
        data: response.data,
        status: response.status,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error(`Proxy error for endpoint ${endpoint}:`, error);

      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          return {
            success: false,
            error: 'Backend service unavailable',
            message: 'Certifique-se que o servidor da API está rodando',
            timestamp: new Date().toISOString(),
          };
        }

        return {
          success: false,
          error: error.message,
          details: error.response?.data,
          status: error.response?.status || 500,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Erro ao processar requisição de proxy',
        timestamp: new Date().toISOString(),
      };
    }
  }

  // Métodos específicos para cada tipo de arbitragem
  async getDirectArbitrageTest(params: {
    full?: string;
    limit?: string;
    minSpread?: string;
  }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'debug/direct-exchange-test',
      params,
    });
  }

  async getDirectArbitrageOpportunities(params: {
    symbols?: string;
    minSpread?: string;
  }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'direct/arbitrage',
      params,
    });
  }

  async getOptimizedArbitrageOpportunities(params: {
    categories?: string;
    minSpread?: string;
    maxSymbols?: string;
  }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/arbitrage',
      params,
    });
  }

  async getDeFiOpportunities(params: { minSpread?: string }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/defi-opportunities',
      params,
    });
  }

  async getMemeOpportunities(params: { minSpread?: string }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/meme-opportunities',
      params,
    });
  }

  async getTrendingOpportunities(params: { minSpread?: string }) {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/trending-opportunities',
      params,
    });
  }

  async getConnectivityTest() {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'direct/connectivity-test',
    });
  }

  async getOptimizedConnectivityTest() {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/connectivity-test',
    });
  }

  async getAvailableCategories() {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'optimized/categories',
    });
  }

  async getTestOptimized() {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'test-optimized',
    });
  }

  async getArbitragePairs() {
    return this.proxyToArbitrageEndpoint({
      endpoint: 'arbitrage-pairs',
    });
  }
}
