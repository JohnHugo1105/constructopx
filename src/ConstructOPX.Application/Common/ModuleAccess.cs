using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Application.Common;

public static class ModuleAccess
{
    public static Module Required(string permission) => permission switch
    {
        Permissions.PurchasingRead or Permissions.PurchasingReceive or Permissions.PurchasingManage or Permissions.PurchasingApprove or Permissions.ReceivingRecord => Module.Purchasing,
        Permissions.InventoryRead or Permissions.InventoryManage => Module.Stock,
        Permissions.PayrollRead or Permissions.PayrollRun or Permissions.PayrollApprove or Permissions.PayrollRulesManage or
            Permissions.StatutoryManage or Permissions.TimeClockReview or Permissions.TimeClockManage => Module.Payroll,
        Permissions.ProgressRead or Permissions.ProgressWrite or Permissions.ScheduleRead or Permissions.ScheduleWrite => Module.Planning,
        Permissions.BillingRead or Permissions.BillingManage or Permissions.BillingApprove => Module.Billing,
        Permissions.SubcontractsRead or Permissions.SubcontractsManage or Permissions.SubcontractsApprove => Module.Subcontracts,
        Permissions.ShopManage => Module.Shop,
        Permissions.CashManage => Module.Cash,
        _ => Module.None
    };

    public static bool Allows(this Module grants, string permission) => grants.HasFlag(Required(permission));
}
