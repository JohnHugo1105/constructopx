import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { settle } from '../../testing/dom';
import { START_RECORDING, whenAskedToRecord } from './start-recording';

let opened = 0;

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Page {
  constructor() {
    whenAskedToRecord(() => opened++);
  }
}

async function open(url: string) {
  opened = 0;
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: 'tasks', component: Page }])],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, Page);
  await settle(harness.fixture);
  return { harness, router: TestBed.inject(Router) };
}

describe('whenAskedToRecord', () => {
  it('opens the form for someone who came through Record, and drops the mark so a reload does not', async () => {
    const { router } = await open('/tasks?scope=all&new=1');

    expect(opened).toBe(1);
    expect(router.url).toBe('/tasks?scope=all');
  });

  it('leaves the form closed for everyone else', async () => {
    const { router } = await open('/tasks?scope=all');

    expect(opened).toBe(0);
    expect(router.url).toBe('/tasks?scope=all');
  });

  it('opens it again when Record is used while the page is already open', async () => {
    const { harness, router } = await open('/tasks');

    for (const times of [1, 2]) {
      await router.navigate(['/tasks'], { queryParams: START_RECORDING });
      await settle(harness.fixture);
      expect(opened).toBe(times);
      expect(router.url).toBe('/tasks');
    }
  });
});
