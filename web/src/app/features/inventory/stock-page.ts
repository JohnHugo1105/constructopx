import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { SessionState } from '../../core/session/session-state';
import {
  CATEGORY,
  CATEGORY_FILTERS,
  categoryFilterLabel,
  itemWords,
  placesWords,
  quantityWithUnit,
} from './inventory-presentation';
import { StockListState } from './stock-list-state';
import { StockPlaces } from './stock-places';

/**
 * The stock list, a row for each item: what it is, where it is and how many there are, paged by the server. Active items are listed;
 * retired ones sit behind "Retired items". People who manage stock get the one next step, "Add an item".
 */
@Component({
  selector: 'app-stock-page',
  imports: [
    RouterLink,
    PageHeader,
    SearchBox,
    Button,
    Icon,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
  ],
  providers: [StockPlaces, StockListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stock-page.html',
  styleUrl: './stock-page.scss',
})
export class StockPage {
  protected readonly state = inject(StockListState);
  private readonly session = inject(SessionState);
  private readonly places = inject(StockPlaces);

  protected readonly canManage = this.session.permit(Permission.inventoryManage);
  protected readonly filters = CATEGORY_FILTERS;
  protected readonly filterLabel = categoryFilterLabel;

  constructor() {
    this.places.load();
  }

  /** Nothing recorded yet: the empty list leads to the first item, without a search box and filters in the way. */
  protected readonly bare = computed(
    () =>
      !this.state.loadingFirst() &&
      this.state.items().length === 0 &&
      !this.state.query.isFiltered() &&
      this.state.error() === null,
  );

  /** The rows with their words worked out, so the template only prints them. */
  protected readonly rows = computed(() =>
    this.state.items().map((item) => ({
      id: item.id,
      description: item.description,
      icon: CATEGORY[item.category].icon,
      about: itemWords(item),
      // An item with nothing left says "No stock anywhere" instead of a zero.
      places: placesWords(item.balances),
      quantity: item.totalQuantity > 0 ? quantityWithUnit(item.totalQuantity, item.unit) : '',
    })),
  );

  /** "24 items", or "3 retired items", so it is plain which ones are listed. */
  protected readonly totalLabel = computed(() => {
    const total = this.state.total();
    const noun = this.state.query.values().retired ? 'retired item' : 'item';
    return total === 1 ? `1 ${noun}` : `${total} ${noun}s`;
  });

  protected placeChanged(event: Event): void {
    this.state.query.set({ place: (event.target as HTMLSelectElement).value });
  }
}
