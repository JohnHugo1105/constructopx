import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Pager } from './pager';

@Component({
  imports: [Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-pager [page]="page()" [pageSize]="20" [total]="total()" noun="projects" (pageChange)="requested.push($event)" />`,
})
class Host {
  readonly page = signal(1);
  readonly total = signal(45);
  readonly requested: number[] = [];
}

async function open(page = 1, total = 45) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.page.set(page);
  fixture.componentInstance.total.set(total);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const live = (root: HTMLElement) => root.querySelector('[role="status"]')!;
const button = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((item) => item.textContent?.trim() === name)!;

describe('Pager', () => {
  it('shows where the person is and how many there are', async () => {
    const { root } = await open(2);

    expect(root.querySelector('.pager__summary')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Showing 21 to 40 of 45 projects',
    );
    expect(root.querySelector('.pager__position')!.textContent).toBe('Page 2 of 3');
  });

  it('asks for the previous or next page, and never past either end', async () => {
    const { root, host } = await open(1);

    expect(button(root, 'Previous').hasAttribute('disabled')).toBe(true);
    button(root, 'Next').click();
    expect(host.requested).toEqual([2]);

    const last = await open(3);
    expect(button(last.root, 'Next').hasAttribute('disabled')).toBe(true);
    button(last.root, 'Previous').click();
    expect(last.host.requested).toEqual([2]);
  });

  it('tells a screen reader, politely, how many there are and which page this is', async () => {
    const { root } = await open(2);

    expect(live(root).getAttribute('aria-live')).toBe('polite');
    expect(live(root).textContent).toBe('45 projects, page 2 of 3');
  });

  it('announces a count even when everything fits on one page, where no buttons show', async () => {
    const { root } = await open(1, 7);

    expect(root.querySelector('nav')).toBeNull();
    expect(live(root).textContent).toBe('7 projects');
  });

  it('keeps the announcement up to date when a filter changes the total, and says "project" for one', async () => {
    const { fixture, root, host } = await open(1, 45);

    host.total.set(1);
    await settle(fixture);

    expect(live(root).textContent).toBe('1 project');
  });
});
