using System;
using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.Entities
{
    public class RestaurantOrderSequence
    {
        public Guid RestaurantId { get; set; }
        
        public int NextOrderNumber { get; set; }

        public int NextBillNumber { get; set; } = 1;

        public int NextReceiptNumber { get; set; } = 1;

        public Restaurant Restaurant { get; set; } = null!;
    }
}
