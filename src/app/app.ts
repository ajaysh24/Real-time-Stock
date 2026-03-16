import { Component, computed, OnInit } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { StockService } from './stock.service';
import { Stock, StockSymbol } from './stock.types';

@Component({
  selector: 'app-root',
  imports: [DecimalPipe, CommonModule],
  templateUrl: './app.html',
  styleUrls: ['./app.css']
})
export class App  implements OnInit  {
 title = 'Real-time Stock Dashboard';

 stocks = computed<Stock[]>(() => this.stockService.stocks());

  constructor(private stockService: StockService) {}
  ngOnInit(): void {
  }

  trackBySymbol(_: number, stock: Stock): StockSymbol {
    return stock.symbol;
  }

  toggle(stock: Stock): void {
    this.stockService.toggleSymbol(stock.symbol);
  }

  isActive(stock: Stock): boolean {
    return this.stockService.isActive(stock.symbol);
  }

  cardClass(stock: Stock): { [klass: string]: boolean } {
    const active = this.isActive(stock);
    if (!active) {
      return { 'stock-card': true, off: true };
    }

    const dir = this.stockService.getDirection(stock.symbol);
    return {
      'stock-card': true,
      up: dir === 1,
      down: dir === -1,
    };
  }
}
