namespace Pspsps.Domain.Pets;

/// <summary>What a walked frog digs up: coins, or a food only found by digging (<see cref="PetCare.FoundFoods"/>).</summary>
public enum PetFind
{
    Coins,
    Food,
}

/// <summary>
/// One dig of a walked frog (<see cref="Players.Player.DigWithPet"/>): what it found, how many coins (none for food) and
/// which food (none for coins).
/// </summary>
public sealed record PetDig(PetFind Find, int Coins, string? FoodId);
