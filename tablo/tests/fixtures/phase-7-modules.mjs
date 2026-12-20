// Synthetic, local-only fixtures. Never imported by the application build.
export const restaurantId = '11111111-1111-4111-8111-111111111111';
export const outletId = '22222222-2222-4222-8222-222222222222';
export const itemId = '33333333-3333-4333-8333-333333333333';
export const guest = {id:'qa-guest',restaurantId,name:'QA Guest',phone:'9000000000',email:'guest@example.test',tags:['Regular'],loyaltyPointsBalance:20,totalSpend:1200,totalVisits:4,firstVisitUtc:'2026-12-01T10:00:00Z',lastVisitUtc:'2026-12-14T10:00:00Z'};
export const outlet = {outletId,restaurantId,name:'QA Riverside',address:'Local test outlet',phone:'9000000000',isOpenNow:true,operatingHours:'09:00 - 23:00',leadTimeMinutes:20,minOrderAmount:0,deliveryBaseFee:0,freeDeliveryAboveAmount:0,isPublished:true,isTemporarilyClosed:false};
export const calls=[];
export async function fixtureApi(endpoint, options={}) {
  calls.push({endpoint,options});
  if (globalThis.phase7Fail) throw new Error('Deliberate QA offline state');
  if (options.method && options.method !== 'GET') {
    if (endpoint.endsWith('/menu-publish/preview')) return {centralRestaurantId:restaurantId,targetOutletIds:JSON.parse(options.body).targetOutletIds,itemsToAddCount:1,itemsToUpdateCount:0,overridesPreview:[{menuItemId:itemId,itemName:'QA Green Bowl',centralPrice:240}]};
    if (endpoint.endsWith('/menu-publish/execute')) return {outletsUpdatedCount:1,itemsUpdatedCount:1,success:true};
    if (endpoint==='/storefront/checkout') return {orderId:'qa-order',orderNumber:12,token:'Q12',status:'Placed',totalPayable:252,isReplay:false};
    throw new Error('This QA action is not connected to a real service');
  }
  if (endpoint.startsWith('/restaurants/') && (endpoint.endsWith('/menu') || endpoint.endsWith('/menu/admin'))) return {categories:[{id:'qa-category',name:'Lunch',menuItems:[{id:itemId,name:'QA Green Bowl',price:240,isAvailable:true,imageUrl:'/brand/tablo-symbol-v4.svg',modifierGroups:[]}]}]};
  if (endpoint.endsWith('/service-desk/tables')) return [{id:'qa-table',tableNumber:4,isActive:true,status:'Occupied',activeOrdersCount:1,openBillTotal:252}];
  if (endpoint.includes('/service-desk/')&&endpoint.endsWith('/groups')) return [];
  if (endpoint.includes('/service-desk/')&&endpoint.includes('/bill')) return {tableId:'qa-table',tableNumber:4,openBills:[{id:'qa-bill',billNumber:'QA-12',tableNumber:4,status:'Open',revision:'qa',paidAmount:0,remainingAmount:252,subtotal:240,tax:12,totalAmount:252,discount:0,canSettle:true,payments:[],paymentMethods:['Cash','UPI','Card'],orders:[{id:'qa-order',orderNumber:12,status:'Served',items:[{id:'qa-line',name:'QA Green Bowl',quantity:1,unitPrice:240}]}]}],openBill:null,recentSettlements:[],unbilledActiveOrderCount:0};
  if(endpoint.includes('ServiceRequests')) return [];
  if(endpoint.includes('/parcel/settings')) return {chargeMode:'FlatPerOrder',flatRate:15,percentage:0,isTaxable:false,taxRate:0};
  if(endpoint.includes('/parcel/')) return [];
  if (endpoint.includes('/settings/billing/pricing')) return {mode:'Exclusive',rate:5,itemRates:{}};
  if (endpoint==='/storefront/outlets' || endpoint.startsWith('/storefront/outlets?') || (endpoint.includes('/storefront/restaurants/') && endpoint.endsWith('/outlets'))) return [outlet];
  if (endpoint.includes('/storefront/outlets/')&&endpoint.endsWith('/menu')) return [{id:itemId,name:'QA Green Bowl',description:'Local fixture dish',category:'Lunch',price:240,isAvailable:true,modifiers:[{id:'qa-modifier',name:'Extra vegetables',priceDelta:20,isAvailable:true}]}];
  if (endpoint.endsWith('/inventory/outlets')) return [{id:outletId,name:outlet.name,code:'QA',isCentralKitchen:false,isActive:true,address:outlet.address}];
  if (endpoint.endsWith('/inventory/ingredients')) return [{id:'qa-ingredient',name:'QA Rice',baseUnit:'kg',onHandQuantity:10,currentAverageCost:80,isActive:true,isLowStock:false}];
  if (endpoint.endsWith('/batches')) return [{id:'qa-batch',batchCode:'QA-001',recipeName:'QA Rice Base',targetQuantity:10,unit:'kg',unitProductionCost:80,totalCost:800,status:'Completed'}];
  if (endpoint.includes('/central-kitchen/transfers')) return [];
  if (endpoint.includes('/crm/customers/')) return {customer:guest,ledger:[]};
  if (endpoint.includes('/crm/customers')) return [guest];
  if (endpoint.includes('/crm/feedback')) return [];
  if (endpoint.includes('/marketplace/stores')) return [{id:'qa-store',provider:'Swiggy',externalStoreId:'QA-123',storeStatus:'Online',autoAccept:false}];
  if (endpoint.includes('/marketplace/items')||endpoint.includes('/marketplace/outbound-updates')) return [];
  throw new Error('Unhandled QA endpoint: '+endpoint);
}
