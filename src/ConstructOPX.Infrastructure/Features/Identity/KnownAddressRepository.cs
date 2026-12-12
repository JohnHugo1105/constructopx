using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Identity;

internal sealed class KnownAddressRepository(ConstructOpxDbContext db) : IKnownAddressRepository
{
    // Sign-in runs before anyone is signed in, so the tenant filter would match nothing; the person's id (found by username) scopes the rows instead.
    public async Task<IReadOnlyList<KnownSignInAddress>> ListForUserAsync(Guid userId, CancellationToken cancellationToken) =>
        await db.Set<KnownSignInAddress>().IgnoreQueryFilters().Where(item => item.UserId == userId).ToListAsync(cancellationToken);

    public void Add(KnownSignInAddress address) => db.Set<KnownSignInAddress>().Add(address);

    public void Remove(KnownSignInAddress address) => db.Set<KnownSignInAddress>().Remove(address);
}
