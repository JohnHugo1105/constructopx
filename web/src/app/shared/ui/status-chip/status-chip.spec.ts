import { TestBed } from '@angular/core/testing';
import { BUDGET_HEALTH, StatusChip } from './status-chip';

function draw(label: string, tone: string, icon: string): HTMLElement {
  const fixture = TestBed.createComponent(StatusChip);
  fixture.componentRef.setInput('label', label);
  fixture.componentRef.setInput('tone', tone);
  fixture.componentRef.setInput('icon', icon);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('StatusChip', () => {
  it('shows the state in words with an icon, never colour alone', () => {
    const root = draw('Over budget', 'danger', 'error');

    expect(root.textContent!.replace(/\s+/g, ' ').trim()).toBe('Over budget');
    expect(root.querySelector('app-icon')).not.toBeNull();
    expect(root.querySelector('.chip')!.className).toContain('chip--danger');
  });

  it('defaults to a neutral tone', () => {
    const fixture = TestBed.createComponent(StatusChip);
    fixture.componentRef.setInput('label', 'Draft');
    fixture.componentRef.setInput('icon', 'pencil');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.chip')!.className).toContain('chip--neutral');
  });

  it('gives every budget health one tone, one icon and one set of words, so the dashboard and a project page agree', () => {
    expect(Object.values(BUDGET_HEALTH).map((health) => health.label)).toEqual([
      'On track',
      'Near the limit',
      'Over budget',
      'No budget',
    ]);
    expect(new Set(Object.values(BUDGET_HEALTH).map((health) => health.icon)).size).toBe(4);
  });
});
