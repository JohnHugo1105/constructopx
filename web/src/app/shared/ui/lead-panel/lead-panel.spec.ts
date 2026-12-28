import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { settle, text, texts } from '../../../testing/dom';
import { LeadPanel } from './lead-panel';

@Component({
  imports: [LeadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-lead-panel title="On course to finish on budget" [strip]="strip()" [loading]="loading()">
      <p leadText>One line more</p>
      <p class="figure">The ruler</p>
      <p leadWhy>Because</p>
      <a leadActions href="/next">Next step</a>
    </app-lead-panel>
  `,
})
class Host {
  readonly strip = signal<readonly string[]>(['Riverside', '33% built']);
  readonly loading = signal(false);
}

describe('LeadPanel', () => {
  it('leads with the answer, named for people who move by headings, and puts each part in its place', async () => {
    const fixture = TestBed.createComponent(Host);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;

    const section = root.querySelector('section')!;
    const heading = root.querySelector('h2')!;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(texts(root, '.strip span')).toEqual(['Riverside', '33% built']);
    expect(text(root, '.text')).toBe('One line more');
    expect(text(root, '.why')).toBe('Because');
    expect(text(root, '.actions')).toBe('Next step');
    expect(text(root, 'section > .figure')).toBe('The ruler');
  });

  it('keeps its place while the figures load, says so, and shows no empty strip', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.loading.set(true);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('section')!.getAttribute('aria-busy')).toBe('true');
    expect(text(root, 'h2.visually-hidden')).toBe('On course to finish on budget');
    expect(root.querySelector('.actions')).toBeNull();

    fixture.componentInstance.loading.set(false);
    fixture.componentInstance.strip.set([]);
    await settle(fixture);
    expect(root.querySelector('.strip')).toBeNull();
    expect(root.querySelector('section')!.getAttribute('aria-busy')).toBe('false');
  });
});
