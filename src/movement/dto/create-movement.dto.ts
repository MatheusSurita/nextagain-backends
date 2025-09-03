export class CreateMovementDto {
  selectedBuyBroker: string;
  selectedSellBroker: string;
  selectedCurrency: string;
  volume: string;
  buyPrice: string;
  sellPrice: string;
  brokerBuyIcon: string;
  brokerSellIcon: string;
  currencyIcon: string;
  userId: string; // Adicione este campo
}
