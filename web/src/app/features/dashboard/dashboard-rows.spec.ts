import { leadFact } from './dashboard-rows';
import { DashboardHealthCounts } from './dashboard.models';

function counts(overrides: Partial<DashboardHealthCounts> = {}): DashboardHealthCounts {
  return { overBudget: 0, unbudgeted: 0, nearLimit: 0, onTrack: 0, ...overrides };
}

describe('leadFact', () => {
  it('leads with how many projects need attention, and what kind', () => {
    const fact = leadFact(counts({ overBudget: 1, nearLimit: 1, onTrack: 1 }));

    expect(fact.headline).toBe('2 projects need attention');
    expect(fact.detail).toBe('1 over budget, 1 near the limit');
    expect(fact.tone).toBe('warning');
  });

  it('says "1 project needs attention" in the singular', () => {
    expect(leadFact(counts({ unbudgeted: 1, onTrack: 1 }))).toMatchObject({
      headline: '1 project needs attention',
      detail: '1 unbudgeted',
    });
  });

  it('says plainly that no project is over its total budget when none needs attention, and points to the breakdown', () => {
    const fact = leadFact(counts({ onTrack: 1 }));

    expect(fact.headline).toBe('No project is over its total budget');
    expect(fact.detail).toContain('whole budget');
    expect(fact.tone).toBe('success');
  });

  it('turns amber when nothing is over budget but projects are forecast to finish over it', () => {
    const fact = leadFact(counts({ onTrack: 2 }), 1);

    expect(fact).toMatchObject({
      headline: '1 project forecast to finish over budget',
      detail:
        "Spending is running ahead of the work done. Open the project's Progress tab to see why.",
      tone: 'warning',
      icon: 'warning',
    });
    expect(leadFact(counts({ onTrack: 2 }), 3).headline).toBe(
      '3 projects forecast to finish over budget',
    );
  });

  it('keeps the over budget headline and adds the forecast count to its second line', () => {
    const fact = leadFact(counts({ overBudget: 1, onTrack: 1 }), 2);

    expect(fact.headline).toBe('1 project needs attention');
    expect(fact.detail).toBe('1 over budget, 2 forecast to finish over budget');
    expect(fact.tone).toBe('warning');
  });

  it('warns about commitment overruns even without a progress forecast', () => {
    const fact = leadFact(counts({ forecastOverBudget: 1, onTrack: 1 }), 0);

    expect(fact.headline).toBe('1 project forecast to finish over budget');
    expect(fact.detail).toContain('open commitments and spending against the work done');
    expect(fact.tone).toBe('warning');
  });

  it('adds only forecast-only projects to the attention count when exclusive counts are available', () => {
    const fact = leadFact(counts({ overBudget: 1, forecastOverBudget: 2, nearLimit: 1 }), 10);

    expect(fact.headline).toBe('4 projects need attention');
    expect(fact.detail).toContain('1 over budget, 1 near the limit, 2 forecast to finish over budget');
    expect(leadFact(counts({ overBudget: 1, forecastOverBudget: 0 }), 1).detail).toBe('1 over budget');
  });

  it('stays green when nothing is over and nothing is forecast over, with no forecast words at all', () => {
    for (const count of [0, undefined]) {
      const fact = leadFact(counts({ onTrack: 1 }), count);
      expect(fact.headline).toBe('No project is over its total budget');
      expect(fact.tone).toBe('success');
      expect(`${fact.headline} ${fact.detail}`).not.toContain('forecast');
    }
  });

  it('does not claim anything is on track when nothing has been budgeted or spent', () => {
    expect(leadFact(counts())).toMatchObject({
      headline: 'Nothing to track yet',
      tone: 'neutral',
    });
  });

  it('counts every project in the list, whichever page the rows on screen come from', () => {
    // 40 projects in all and 25 over budget: a page of 20 on track rows still says so.
    expect(leadFact(counts({ overBudget: 25, onTrack: 15 })).headline).toBe(
      '25 projects need attention',
    );
  });
});
