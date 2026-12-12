namespace ConstructOPX.Domain.Common;

/// <summary>
/// The caller is known but may not do this from where it is (for example a time clock sending from a network it is not allowed to use). The message
/// is written for the person who has to fix it and is shown as is; the answer is 403.
/// </summary>
public sealed class AccessRefusedException(string message) : Exception(message);
