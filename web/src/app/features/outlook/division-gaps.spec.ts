import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { DivisionGaps } from './division-gaps';
import { DivisionOutlook } from './outlook.models';
import { divisionFixture, outlookFixture } from './testing/outlook-fixtures';

async function open(divisions: readonly DivisionOutlook[], tablet = true) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Viewport, useValue: { isTablet: signal(tablet), isDesktop: signal(tablet) } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
  const fixture = TestBed.createComponent(DivisionGaps);
  const sum = (pick: (item: DivisionOutlook) => number | null) =>
    divisions.reduce((total, item) => total + (pick(item) ?? 0), 0);
  fixture.componentRef.setInput(
    'outlook',
    outlookFixture({
      divisions,
      position: { ...outlookFixture().position, actualMinor: sum((item) => item.actualMinor) },
      earnedMinor: sum((item) => item.earnedMinor),
    }),
  );
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

const division = (number: number, actualMinor: number, earnedMinor: number | null) =>
  divisionFixture({
    division: number,
    name: `Division ${number}`,
    actualMinor,
    earnedMinor,
    aheadMinor: earnedMinor === null ? null : actualMinor - earnedMinor,
  });

describe('DivisionGaps', () => {
  it('says for each division how its costs compare with its work, in words beside the bars', async () => {
    const { root } = await open([
      division(3, 420_000_000, 150_000_000),
      division(9, 80_000_000, 0),
      division(5, 100_000_000, 100_000_000),
      division(15, 100_000_000, 140_000_000),
    ]);

    expect(texts(root, '.gap__name b')).toEqual([
      'Division 3',
      'Division 9',
      'Division 5',
      'Division 15',
    ]);
    expect(texts(root, '.gap__name .text-muted')).toEqual([
      '₱2.7M ahead of the work',
      'No progress recorded',
      'In step with the work',
      '₱400K less than the work is worth',
    ]);
    expect(text(root, '.gap__amounts')).toContain('Spent ₱4.2M');
    expect(text(root, '.panel__head p')).toBe('₱7M spent for ₱3.9M of recorded work');
  });

  it('draws every bar on one scale, so the one that is out of step stands out', async () => {
    const { root } = await open([
      division(3, 400_000_000, 100_000_000),
      division(5, 100_000_000, 0),
    ]);

    const widths = Array.from(root.querySelectorAll<HTMLElement>('.gap__bars i')).map(
      (bar) => bar.style.width,
    );
    expect(widths).toEqual(['100%', '25%', '25%', '0%']);
  });

  it('leaves out divisions with neither costs nor work', async () => {
    const { root } = await open([
      division(3, 400_000_000, 100_000_000),
      division(5, 0, 0),
      division(6, 0, null),
    ]);

    expect(root.querySelectorAll('.gap')).toHaveLength(1);
  });

  it('starts with the few that matter most and opens the rest on request, fewer on a phone', async () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      division(index + 1, 100_000_000, 50_000_000),
    );

    const wide = await open(many);
    expect(wide.root.querySelectorAll('.gap')).toHaveLength(5);
    buttonNamed(wide.root, 'Show 3 more').click();
    await settle(wide.fixture);
    expect(wide.root.querySelectorAll('.gap')).toHaveLength(8);
    expect(wide.root.querySelector('.rows__more')).toBeNull();
    TestBed.resetTestingModule();

    const phone = await open(many, false);
    expect(phone.root.querySelectorAll('.gap')).toHaveLength(3);
    TestBed.resetTestingModule();

    // One more is shown rather than hidden behind a button of the same height.
    const six = await open(many.slice(0, 6));
    expect(six.root.querySelectorAll('.gap')).toHaveLength(6);
  });
});
