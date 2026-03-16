export type StockSymbol = 'AAPL' | 'GOOGL' | 'MSFT' | 'TSLA';

export interface Stock {
  symbol: StockSymbol;
  name: string;
  currentPrice: number;
  dayHigh: number;
  dayLow: number;
  wk52High: number;
  wk52Low: number;
}

export interface StockUpdateMessage {
  type: 'snapshot' | 'update';
  stocks: Array<{
    symbol: StockSymbol;
    name?: string;
    price: number;
    dayHigh: number;
    dayLow: number;
    wk52High?: number;
    wk52Low?: number;
  }>;
}

