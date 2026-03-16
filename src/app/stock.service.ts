import { Injectable, signal, computed } from '@angular/core';
import { Stock, StockSymbol, StockUpdateMessage } from './stock.types';

/**
 * Configuration flag to choose data source:
 * - true:  Uses mock SSE server (mock-stock-ws-server.js) - requires running `npm run server`
 * - false: Uses real WebSocket/data source (Finnhub WebSocket in this implementation)
 */
const USE_MOCK_SSE = false;

// Finnhub WebSocket API key provided by the user.
// NOTE: In a real app, do NOT hard-code keys in frontend code.
const FINNHUB_API_KEY = 'd6qh131r01qhcrmk5190d6qh131r01qhcrmk519g';

@Injectable({
  providedIn: 'root',
})
export class StockService {
  /** Internal map of latest stock state. */
  private readonly stocksMap = signal<Record<StockSymbol, Stock>>({
    AAPL: {
      symbol: 'AAPL',
      name: 'Apple',
      currentPrice: 190,
      dayHigh: 192,
      dayLow: 188,
      wk52High: 210,
      wk52Low: 140,
    },
    GOOGL: {
      symbol: 'GOOGL',
      name: 'Alphabet',
      currentPrice: 140,
      dayHigh: 142,
      dayLow: 138,
      wk52High: 160,
      wk52Low: 100,
    },
    MSFT: {
      symbol: 'MSFT',
      name: 'Microsoft',
      currentPrice: 330,
      dayHigh: 333,
      dayLow: 325,
      wk52High: 360,
      wk52Low: 260,
    },
    TSLA: {
      symbol: 'TSLA',
      name: 'Tesla',
      currentPrice: 230,
      dayHigh: 235,
      dayLow: 220,
      wk52High: 300,
      wk52Low: 150,
    },
  });

  /**
   * Opening prices per symbol for the current trading day.
   * Used to decide up/down (compare current price vs today's opening).
   */
  private readonly openingPrices = signal<Partial<Record<StockSymbol, number>>>({});

  /** Whether a card is active (ON) or not. */
  readonly activeMap = signal<Record<StockSymbol, boolean>>({
    AAPL: true,
    GOOGL: true,
    MSFT: true,
    TSLA: true,
  });

  /** Exposed list of stocks, ordered. */
  readonly stocks = computed(() => {
    const map = this.stocksMap();
    return (['AAPL', 'GOOGL', 'MSFT', 'TSLA'] as StockSymbol[]).map((symbol) => map[symbol]);
  });

  /** WebSocket handle for real data source (Finnhub). */
  private ws: WebSocket | null = null;

  /** LocalStorage key prefix for opening prices (per day). */
  private readonly openingPriceStorageKey = 'stock-app:opening-prices';

  constructor() {
    if (USE_MOCK_SSE) {
      this.connectMockSse();
    } else {
      // Hook for real WebSocket / external API
      this.connectRealDataSource();
    }

    this.loadOpeningPricesForToday();

    // In mock mode, if there is nothing stored for today yet, seed opening prices
    // to the initial mock values so cards immediately show up/down correctly.
    if (USE_MOCK_SSE) {
      this.seedMockOpeningPricesIfEmpty();
    }
  }

  toggleSymbol(symbol: StockSymbol): void {
    const active = this.activeMap();
    this.activeMap.set({ ...active, [symbol]: !active[symbol] });
  }

  isActive(symbol: StockSymbol): boolean {
    return this.activeMap()[symbol];
  }

  /** -1 = down, 0 = same, 1 = up (based on today's opening price) */
  getDirection(symbol: StockSymbol): -1 | 0 | 1 {
    const current = this.stocksMap()[symbol]?.currentPrice;
    const open = this.openingPrices()[symbol];
    if (open == null || current == null) {
      return 0;
    }
    if (current > open) return 1;
    if (current < open) return -1;
    return 0;
  }

  private eventSource: EventSource | null = null;
  private reconnectTimeout: any = null;
  private isConnecting = false;

  private connectMockSse(): void {
    // Prevent multiple simultaneous connection attempts
    if (this.isConnecting) {
      return;
    }

    // Clear any pending reconnection
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    // Close existing connection if any
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    try {
      this.isConnecting = true;
      console.log('🔌 Connecting to SSE server at http://localhost:4000/events');
      const source = new EventSource('http://localhost:4000/events');
      this.eventSource = source;

      source.onopen = () => {
        this.isConnecting = false;
        console.log('✅ SSE connection opened successfully');
      };

      source.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as StockUpdateMessage;
          console.log('📊 Received stock update:', msg.type, msg.stocks.length, 'stocks');
          this.applyUpdate(msg);
        } catch (err) {
          console.error('❌ Failed to parse SSE message', err, event.data);
        }
      };

      source.onerror = (err) => {
        this.isConnecting = false;
        const readyState = source.readyState;
        console.error('❌ SSE connection error', err, 'readyState:', readyState);
        
        // EventSource.CONNECTING = 0, OPEN = 1, CLOSED = 2
        if (readyState === EventSource.CLOSED) {
          console.log('🔄 Connection closed. Attempting to reconnect in 3 seconds...');
          // Close and reconnect after a delay
          this.reconnectTimeout = setTimeout(() => {
            this.connectMockSse();
          }, 3000);
        }
      };
    } catch (err) {
      this.isConnecting = false;
      console.error('❌ Could not create SSE connection', err);
      // Retry after delay
      this.reconnectTimeout = setTimeout(() => {
        this.connectMockSse();
      }, 3000);
    }
  }

  /**
   * Load today's opening prices from localStorage (if present).
   * Format in storage: { date: 'YYYY-MM-DD', prices: { AAPL: 123.45, ... } }
   */
  private loadOpeningPricesForToday(): void {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      const raw = window.localStorage.getItem(this.openingPriceStorageKey);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw) as {
        date: string;
        prices: Partial<Record<StockSymbol, number>>;
      };
      const today = new Date().toISOString().slice(0, 10);
      if (parsed.date === today && parsed.prices) {
        this.openingPrices.set(parsed.prices);
      }
    } catch (err) {
      console.error('Failed to load opening prices from localStorage', err);
    }
  }

  /**
   * For mock mode: if no opening prices are stored for today yet,
   * initialise them from the initial mock stock values so that
   * cards immediately have a meaningful green/red state.
   */
  private seedMockOpeningPricesIfEmpty(): void {
    const currentOpening = this.openingPrices();
    const hasAny = Object.keys(currentOpening).length > 0;
    if (hasAny) {
      return;
    }

    const initial: Partial<Record<StockSymbol, number>> = {
      AAPL: this.stocksMap().AAPL.currentPrice,
      GOOGL: this.stocksMap().GOOGL.currentPrice,
      MSFT: this.stocksMap().MSFT.currentPrice,
      TSLA: this.stocksMap().TSLA.currentPrice,
    };

    this.openingPrices.set(initial);
    this.saveOpeningPrices();
  }

  /**
   * Persist today's opening prices to localStorage.
   */
  private saveOpeningPrices(): void {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const payload = {
        date: today,
        prices: this.openingPrices(),
      };
      window.localStorage.setItem(this.openingPriceStorageKey, JSON.stringify(payload));
    } catch (err) {
      console.error('Failed to save opening prices to localStorage', err);
    }
  }

  /**
   * Connect to real-time prices using Finnhub WebSocket with the provided API key.
   * Uses the same StockUpdateMessage shape so the rest of the app stays unchanged.
   */
  private connectRealDataSource(): void {
    // Close any existing connection
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    const url = `wss://ws.finnhub.io?token=${FINNHUB_API_KEY}`;
    console.log('🔌 Connecting to Finnhub WebSocket:', url);

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      console.log('✅ Finnhub WebSocket connected');
      // Subscribe to the four tech stocks
      (['AAPL', 'GOOGL', 'MSFT', 'TSLA'] as StockSymbol[]).forEach((symbol) => {
        const msg = { type: 'subscribe', symbol };
        ws.send(JSON.stringify(msg));
        console.log('✅ Finnhub WebSocket message sent', msg);
      });
    };

    ws.onmessage = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data as string);
        console.log('✅ Finnhub WebSocket payload', payload);
        // Finnhub sends { type: 'trade', data: [ { s: 'AAPL', p: 123.45, ...}, ... ] } and pings, etc.
        if (payload.type !== 'trade' || !Array.isArray(payload.data)) {
          return;
        }

        const current = this.stocksMap();
        const updatesBySymbol: Partial<Record<StockSymbol, {
          symbol: StockSymbol;
          name?: string;
          price: number;
          dayHigh: number;
          dayLow: number;
          wk52High?: number;
          wk52Low?: number;
        }>> = {};

        for (const trade of payload.data as Array<{ s: string; p: number }>) {
          const symbol = trade.s as StockSymbol;
          if (!['AAPL', 'GOOGL', 'MSFT', 'TSLA'].includes(symbol)) {
            continue;
          }
          const price = trade.p;
          const existing = current[symbol];

          const prev = updatesBySymbol[symbol] ?? {
            symbol,
            name: existing?.name ?? symbol,
            price: existing?.currentPrice ?? price,
            dayHigh: existing?.dayHigh ?? price,
            dayLow: existing?.dayLow ?? price,
            wk52High: existing?.wk52High,
            wk52Low: existing?.wk52Low,
          };

          // Update with latest trade price
          const dayHigh = Math.max(prev.dayHigh, price);
          const dayLow = Math.min(prev.dayLow, price);

          updatesBySymbol[symbol] = {
            ...prev,
            price,
            dayHigh,
            dayLow,
          };
        }

        const updates = Object.values(updatesBySymbol) as StockUpdateMessage['stocks'];
        if (updates.length > 0) {
          const msg: StockUpdateMessage = {
            type: 'update',
            stocks: updates,
          };
          this.applyUpdate(msg);
        }
      } catch (err) {
        console.error('❌ Error handling Finnhub WebSocket message', err, event.data);
      }
    };

    ws.onerror = (err) => {
      console.error('❌ Finnhub WebSocket error', err);
    };

    ws.onclose = (ev) => {
      console.warn('⚠️ Finnhub WebSocket closed', ev.code, ev.reason);
      this.ws = null;
      // Optional: simple reconnect logic
      setTimeout(() => this.connectRealDataSource(), 5000);
    };
  }

  private applyUpdate(msg: StockUpdateMessage): void {
    const current = this.stocksMap();
    const updatedStocks: Record<StockSymbol, Stock> = { ...current };
    const opening = { ...this.openingPrices() };

    msg.stocks.forEach((incoming) => {
      const symbol = incoming.symbol;
      const existing = current[symbol];
      if (!existing) {
        // For new symbols, today's opening is first received price (if not already set).
        if (opening[symbol] == null) {
          opening[symbol] = incoming.price;
        }
        updatedStocks[symbol] = {
          symbol,
          name: incoming.name ?? symbol,
          currentPrice: incoming.price,
          dayHigh: incoming.dayHigh,
          dayLow: incoming.dayLow,
          wk52High: incoming.wk52High ?? incoming.dayHigh,
          wk52Low: incoming.wk52Low ?? incoming.dayLow,
        };
      } else {
        // For existing symbols, if we have no opening price stored yet for today,
        // treat the first incoming price of the session as today's opening.
        if (opening[symbol] == null) {
          opening[symbol] = incoming.price;
        }
        updatedStocks[symbol] = {
          ...existing,
          currentPrice: incoming.price,
          dayHigh: incoming.dayHigh,
          dayLow: incoming.dayLow,
          wk52High: incoming.wk52High ?? existing.wk52High,
          wk52Low: incoming.wk52Low ?? existing.wk52Low,
        };
      }
    });

    this.openingPrices.set(opening);
    this.saveOpeningPrices();
    this.stocksMap.set(updatedStocks);
  }
}

