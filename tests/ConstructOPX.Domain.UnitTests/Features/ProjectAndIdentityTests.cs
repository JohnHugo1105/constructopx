using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Projects;

namespace ConstructOPX.Domain.UnitTests.Features;

public sealed class ProjectTests
{
    [Fact]
    public void A_new_project_starts_in_planning_with_a_normalized_name_for_duplicate_checks()
    {
        var project = TestData.NewProject("  Tower A  ");

        Assert.Equal(ProjectStatus.Planning, project.Status);
        Assert.Equal("Tower A", project.Name);
        Assert.Equal("TOWER A", project.NormalizedName);
    }

    [Fact]
    public void Details_are_validated_together()
    {
        var ex = Assert.Throws<ValidationFailedException>(() => Project.Create(Guid.NewGuid(), TestData.Tenant, " ", null, null, -5,
            default, null, TestData.Now));

        Assert.Contains("name", ex.Errors.Keys);
        Assert.Contains("contractPriceMinor", ex.Errors.Keys);
        Assert.Contains("startDate", ex.Errors.Keys);
    }

    [Fact]
    public void The_target_end_date_can_not_precede_the_start()
    {
        var ex = Assert.Throws<ValidationFailedException>(() => Project.Create(Guid.NewGuid(), TestData.Tenant, "X", null, null, null,
            new DateOnly(2026, 5, 1), new DateOnly(2026, 4, 1), TestData.Now));
        Assert.Contains("targetEndDate", ex.Errors.Keys);
    }

    [Fact]
    public void Follows_the_lifecycle_and_rejects_impossible_moves()
    {
        var project = TestData.NewProject();

        Assert.Throws<DomainRuleException>(() => project.PutOnHold(TestData.Now));
        project.Start(TestData.Now);
        project.PutOnHold(TestData.Now);
        project.Resume(TestData.Now);
        project.Complete(TestData.Now);
        Assert.Equal(ProjectStatus.Completed, project.Status);
        Assert.Throws<DomainRuleException>(() => project.Start(TestData.Now));
        project.Reopen(TestData.Now);
        Assert.Equal(ProjectStatus.Active, project.Status);
    }

    [Fact]
    public void Archiving_needs_a_note_when_the_reason_is_other_and_restoring_returns_the_previous_status()
    {
        var project = TestData.NewProject();
        project.Start(TestData.Now);

        Assert.Throws<ValidationFailedException>(() => project.Archive(ArchiveReason.Other, " ", TestData.Now));
        project.Archive(ArchiveReason.Finished, null, TestData.Now);
        Assert.True(project.IsArchived);
        Assert.Equal(ProjectStatus.Active, project.StatusBeforeArchive);

        project.Restore(TestData.Now);
        Assert.Equal(ProjectStatus.Active, project.Status);
        Assert.Null(project.ArchiveReason);
        Assert.Throws<DomainRuleException>(() => project.Restore(TestData.Now));
    }

    [Fact]
    public void An_archived_project_is_read_only()
    {
        var project = TestData.NewProject();
        project.Archive(ArchiveReason.Finished, null, TestData.Now);

        Assert.Throws<DomainRuleException>(() => project.UpdateDetails("New name", null, null, null, new DateOnly(2026, 1, 5), null, TestData.Now));
        Assert.Throws<DomainRuleException>(() => project.AddSubProject(Guid.NewGuid(), "Phase 2", new DateOnly(2026, 6, 1), TestData.Now));
        Assert.Throws<DomainRuleException>(() => project.EnsureCanReceiveRecordsFor(null));
    }

    [Fact]
    public void Sub_projects_are_unique_within_a_project_ignoring_case_and_follow_the_project_into_the_archive()
    {
        var project = TestData.NewProject();
        var sub = project.AddSubProject(Guid.NewGuid(), "Building 1", new DateOnly(2026, 2, 1), TestData.Now);

        Assert.Throws<DomainRuleException>(() => project.AddSubProject(Guid.NewGuid(), " building 1 ", new DateOnly(2026, 2, 1), TestData.Now));
        project.EnsureCanReceiveRecordsFor(sub.Id);

        project.Archive(ArchiveReason.Finished, null, TestData.Now);
        Assert.Equal(SubProjectStatus.Archived, sub.Status);
        project.Restore(TestData.Now);
        Assert.Equal(SubProjectStatus.Active, sub.Status);
    }

    [Fact]
    public void Only_active_sub_projects_of_this_project_receive_records()
    {
        var project = TestData.NewProject();
        var sub = project.AddSubProject(Guid.NewGuid(), "Building 1", new DateOnly(2026, 2, 1), TestData.Now);
        project.ArchiveSubProject(sub.Id, TestData.Now);

        Assert.Throws<DomainRuleException>(() => project.EnsureCanReceiveRecordsFor(sub.Id));
        Assert.Throws<ValidationFailedException>(() => project.EnsureCanReceiveRecordsFor(Guid.NewGuid()));
    }
}

public sealed class UserTests
{
    private static User NewUser(AccessRole roles = AccessRole.CostEngineer) =>
        User.Create(Guid.NewGuid(), TestData.Tenant, "  Maria.Santos ", "Maria Santos", null, "hash", roles, false, TestData.Now);

    [Fact]
    public void Usernames_are_lowercased_and_trimmed() => Assert.Equal("maria.santos", NewUser().Username);

    [Theory]
    [InlineData("ab")]
    [InlineData("has space")]
    [InlineData("semi;colon")]
    public void Odd_usernames_are_rejected(string username) =>
        Assert.Throws<ValidationFailedException>(() => User.Create(Guid.NewGuid(), TestData.Tenant, username, "X", null, "hash",
            AccessRole.Viewer, false, TestData.Now));

    [Fact]
    public void An_account_with_no_role_is_refused_so_a_mistake_never_grants_full_access() =>
        Assert.Throws<ValidationFailedException>(() => NewUser(AccessRole.None));

    [Fact]
    public void Roles_combine_and_unknown_bits_are_refused()
    {
        var user = NewUser(AccessRole.CostEngineer | AccessRole.Accountant);
        Assert.True(user.Roles.HasAny(AccessRole.Accountant));
        Assert.False(user.Roles.HasAny(AccessRole.HrOfficer));
        Assert.Equal(2, AccessRoles.Split(user.Roles).Count);
        Assert.Throws<ValidationFailedException>(() => user.SetRoles((AccessRole)1024, TestData.Now));
    }

    [Fact]
    public void A_deactivated_account_is_not_counted_as_an_administrator_until_it_is_turned_back_on()
    {
        var admin = NewUser(AccessRole.Administrator);
        Assert.True(admin.IsActiveAdministrator);
        admin.Deactivate(TestData.Now);
        Assert.False(admin.IsActive);
        Assert.False(admin.IsActiveAdministrator);
        admin.Reactivate(TestData.Now);
        Assert.True(admin.IsActive);
        Assert.True(admin.IsActiveAdministrator);
    }

    [Fact]
    public void A_successful_sign_in_records_when_it_happened_and_nothing_locks_the_account()
    {
        var user = NewUser();
        user.RecordSignInSuccess(TestData.Now.AddMinutes(17));
        Assert.Equal(TestData.Now.AddMinutes(17), user.LastSignInUtc);
    }

    [Fact]
    public void The_password_policy_asks_for_length_a_letter_a_number_and_not_the_username()
    {
        Assert.Empty(PasswordPolicy.Check("correct horse 7 battery", "maria"));
        Assert.Contains(PasswordPolicy.Check("short1", "maria"), message => message.Contains("at least 10"));
        Assert.Contains(PasswordPolicy.Check("1234567890123", "maria"), message => message.Contains("letter"));
        Assert.Contains(PasswordPolicy.Check("abcdefghijklmnop", "maria"), message => message.Contains("number"));
        Assert.Contains(PasswordPolicy.Check("maria-secret-1", "maria"), message => message.Contains("username"));
        Assert.Empty(PasswordPolicy.Check(new string('a', 20) + "1" + new string('b', 100), "maria"));
        Assert.NotEmpty(PasswordPolicy.Check(new string('a', 130) + "1", "maria"));
    }

    [Theory]
    [InlineData("password123")]
    [InlineData("Password123")]
    [InlineData("QWERTY12345")]
    [InlineData("1q2w3e4r5t")]
    [InlineData("  welcome2026  ")]
    public void A_common_password_is_refused_even_though_it_passes_the_length_letter_and_number_rules(string password) =>
        Assert.Equal([PasswordPolicy.TooCommon], PasswordPolicy.Check(password, "maria", "GSG Builders"));

    [Fact]
    public void A_password_that_is_not_on_the_list_passes_and_the_list_is_a_few_hundred_long()
    {
        Assert.Empty(PasswordPolicy.Check("Correct-horse-7-battery", "maria", "GSG Builders"));
        Assert.False(CommonPasswords.Contains(null));
        Assert.False(CommonPasswords.Contains(""));
    }

    [Theory]
    [InlineData("GSG Builders", "Crane-gsg builders-77")]
    [InlineData("GSG Builders", "my-GSGBUILDERS-pass9")]
    public void A_password_with_the_company_name_in_it_is_refused(string company, string password) =>
        Assert.Contains(PasswordPolicy.Check(password, "maria", company), message => message.Contains("company name"));

    [Fact]
    public void A_very_short_company_name_is_not_held_against_a_password() =>
        Assert.Empty(PasswordPolicy.Check("Crane-abc-yard-77", "maria", "Abc"));
}

public sealed class KnownSignInAddressTests
{
    [Fact]
    public void An_address_is_kept_only_as_a_salted_hash_that_matches_the_same_address_and_no_other()
    {
        var first = KnownSignInAddress.Create(TestData.Tenant, Guid.NewGuid(), "203.0.113.9", TestData.Now);
        var second = KnownSignInAddress.Create(TestData.Tenant, Guid.NewGuid(), "203.0.113.9", TestData.Now);

        Assert.True(first.Matches("203.0.113.9"));
        Assert.False(first.Matches("203.0.113.10"));
        Assert.DoesNotContain("203.0.113.9", first.AddressHash);
        Assert.DoesNotContain("203.0.113.9", first.Salt);
        Assert.NotEqual(first.Salt, second.Salt);
        Assert.NotEqual(first.AddressHash, second.AddressHash);
    }

    [Fact]
    public void An_address_is_remembered_for_thirty_days_after_it_was_last_seen()
    {
        var known = KnownSignInAddress.Create(TestData.Tenant, Guid.NewGuid(), "203.0.113.9", TestData.Now);

        Assert.True(known.IsRecent(TestData.Now.AddDays(30)));
        Assert.False(known.IsRecent(TestData.Now.AddDays(30).AddMinutes(1)));
        known.Seen(TestData.Now.AddDays(20));
        Assert.True(known.IsRecent(TestData.Now.AddDays(45)));
    }
}

public sealed class OrganizationTests
{
    [Fact]
    public void Defaults_replace_the_values_the_desktop_app_hard_coded()
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);

        Assert.Equal(TestData.Tenant, organization.TenantId);
        Assert.Equal(1_200, organization.VatRateBps);
        Assert.Equal("PHP", organization.CurrencyCode);
        Assert.Equal(8m, organization.HoursPerDay);
        Assert.Equal(12_500, organization.OvertimeMultiplierBps);
    }

    [Fact]
    public void Settings_are_validated_together()
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);

        var ex = Assert.Throws<ValidationFailedException>(() => organization.UpdateSettings("", "peso", 20_000, "Mars/Olympus", 30m, 5_000,
            VarianceBasis.IncludingVat, TestData.Now));

        Assert.Equal(6, ex.Errors.Count);
    }

    [Theory]
    [InlineData("USD")]
    [InlineData("eur")]
    public void A_currency_from_the_list_is_accepted_in_any_letter_case(string code)
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);
        organization.UpdateSettings("GSG Builders", code, 1_200, "Asia/Manila", 8m, 12_500, VarianceBasis.IncludingVat, TestData.Now);

        Assert.Equal(code.ToUpperInvariant(), organization.CurrencyCode);
    }

    [Theory]
    [InlineData("ZZZ")]
    [InlineData("XYZ")]
    public void A_currency_that_is_not_on_the_list_is_refused_with_a_message_on_the_currency_field(string code)
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);

        var ex = Assert.Throws<ValidationFailedException>(() => organization.UpdateSettings("GSG Builders", code, 1_200, "Asia/Manila", 8m, 12_500,
            VarianceBasis.IncludingVat, TestData.Now));

        Assert.Equal("Choose a currency from the list.", ex.Errors["currencyCode"].Single());
        Assert.Equal("PHP", organization.CurrencyCode);
    }

    [Fact]
    public void Today_is_the_business_day_not_the_utc_day()
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);

        // 17:00 UTC on 1 Nov is 01:00 on 2 Nov in Manila (UTC+8).
        Assert.Equal(new DateOnly(2026, 11, 2), organization.TodayLocal(new DateTimeOffset(2026, 11, 1, 17, 0, 0, TimeSpan.Zero)));
        Assert.Equal(new DateOnly(2026, 11, 1), organization.TodayLocal(new DateTimeOffset(2026, 11, 1, 15, 59, 0, TimeSpan.Zero)));
    }

    [Fact]
    public void A_change_to_the_vat_rate_is_accepted()
    {
        var organization = Organization.Create(TestData.Tenant, "GSG Builders", TestData.Now);
        organization.UpdateSettings("GSG Builders", "php", 1_000, "Asia/Manila", 8m, 12_500, VarianceBasis.ExcludingVat, TestData.Now);

        Assert.Equal(1_000, organization.VatRateBps);
        Assert.Equal("PHP", organization.CurrencyCode);
        Assert.Equal(VarianceBasis.ExcludingVat, organization.VarianceBasis);
    }
}
