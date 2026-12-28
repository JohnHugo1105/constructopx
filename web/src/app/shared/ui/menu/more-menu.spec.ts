import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { settle, text, texts } from '../../../testing/dom';
import { Viewport } from '../viewport/viewport';
import { MoreMenu } from './more-menu';

@Component({
  imports: [MoreMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-more-menu label="More order actions">
      <button type="button" class="menu__item">Close order</button>
    </app-more-menu>
  `,
})
class Host {}

async function open(desktop: boolean) {
  TestBed.configureTestingModule({
    providers: [
      { provide: Viewport, useValue: { isTablet: signal(desktop), isDesktop: signal(desktop) } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('MoreMenu', () => {
  it.each([
    [true, 'More', 0],
    [false, '', 1],
  ])(
    'is a word on a wide screen and an icon where there is no room (wide: %s)',
    async (wide, words, icons) => {
      const { fixture, root } = await open(wide);

      const trigger = root.querySelector('button')!;
      expect(text(trigger, '.trigger')).toBe(words);
      expect(trigger.querySelectorAll('.trigger app-icon')).toHaveLength(icons);
      // Either way the button says what its list holds.
      expect(trigger.getAttribute('aria-label')).toBe('More order actions');

      trigger.click();
      await settle(fixture);
      expect(texts(root, '.menu__item')).toEqual(['Close order']);
    },
  );
});
