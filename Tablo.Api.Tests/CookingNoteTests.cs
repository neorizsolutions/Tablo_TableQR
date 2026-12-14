using Tablo.Api.Services;
using Tablo.Api.Services.Printing;

namespace Tablo.Api.Tests;

public class CookingNoteTests
{
    [Fact]
    public void NotesAreSingleLineAndPrinterControlsAreRejected()
    {
        Assert.Null(CookingNote.Normalize("  "));
        Assert.Equal("Mild no onions", CookingNote.Normalize(" Mild\r\nno onions "));
        Assert.Throws<ArgumentException>(() => CookingNote.Normalize("test\u001b@"));
        Assert.Throws<ArgumentException>(() => CookingNote.Normalize(new string('a', 256)));
    }

    [Theory]
    [InlineData(58)]
    [InlineData(80)]
    public void KitchenTicketRetainsBothNotesForTheSameDish(int width)
    {
        var id = Guid.NewGuid();
        var ticket = EscPosFormatter.FormatKotTicket("Test", "Kitchen", "K1", 1, 2, null, "New", false, 0, null,
            DateTime.UtcNow, [
                new() { MenuItemId = id, Name = "Curry", Quantity = 1, SpecialInstructions = "Mild" },
                new() { MenuItemId = id, Name = "Curry", Quantity = 1, SpecialInstructions = "Extra spicy" }
            ], null, width);
        foreach (var text in new[] {ticket.ReadableText, System.Text.Encoding.ASCII.GetString(ticket.EscPosBytes)})
        {
            Assert.Contains("Mild", text);
            Assert.Contains("Extra spicy", text);
        }
    }
}
