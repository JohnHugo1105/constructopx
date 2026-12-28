import { Permission } from '../../core/session/permissions';
import { leadFor } from './today-lead';

const can =
  (...permissions: string[]) =>
  (permission: string) =>
    permissions.includes(permission);
const everything = () => true;

describe('leadFor', () => {
  it.each([
    ['Administrator', 'cost'],
    ['ProjectManager', 'cost'],
    ['CostEngineer', 'cost'],
    ['Viewer', 'cost'],
    ['Accountant', 'owed'],
    ['HrOfficer', 'hours'],
    ['WarehouseKeeper', 'delivery'],
  ] as const)("starts the day of a %s with '%s'", (role, lead) => {
    expect(leadFor([role], everything)).toBe(lead);
  });

  it('never leads with something the person may not see: a plan without client billing falls back', () => {
    expect(leadFor(['Accountant'], can(Permission.costsRead))).toBe('cost');
    expect(leadFor(['HrOfficer'], can(Permission.attendanceWrite))).toBe('hours');
    expect(leadFor(['WarehouseKeeper'], can(Permission.inventoryRead))).toBeNull();
  });

  it('goes by what the person may see when the role says nothing', () => {
    expect(leadFor(['SiteForeman'], can(Permission.attendanceWrite))).toBe('hours');
    expect(leadFor([], can(Permission.receivingRecord))).toBe('delivery');
    expect(leadFor(['ShopClerk'], can(Permission.shopManage))).toBeNull();
  });

  it('follows the first of several roles', () => {
    expect(leadFor(['Accountant', 'ProjectManager'], everything)).toBe('owed');
    expect(leadFor(['ProjectManager', 'Accountant'], everything)).toBe('cost');
  });
});
