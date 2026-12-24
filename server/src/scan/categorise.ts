import type { Category } from "@receipt-scanner/shared";
import { plain } from "./text.js";

/**
 * Keywords without diacritics. "PIV*" matches the start of a word, "TEA" only the whole word.
 * The first matching category wins, so specific ones ("ZUBNI PAST*") come before "groceries".
 */
const ITEM_KEYWORDS: [Category, string[]][] = [
  ["drugstore", ["SAMPON*", "SHAMPOO", "ZUBNI*", "TOOTH*", "MYDL*", "SOAP", "SPRCH*", "SHOWER GEL", "DEODOR*", "KREM NA*", "PLENK*", "NAPPIES", "DIAPERS", "HOLIC*", "HOLICI*", "RAZOR*", "KOSMETI*", "VLOZKY", "KONDICIONER*", "PLETOV*"]],
  ["household", ["TOALETNI*", "TOILET PAPER", "PRACI*", "PRASEK NA*", "AVIVAZ*", "DETERGENT", "KUCHYNSKE UTERKY", "UTERK*", "UBROUSK*", "NAPKIN*", "PYTLE", "SACKY", "BIN BAGS", "HOUBICK*", "SAPONAT*", "CISTIC*", "CLEANER", "SVICK*", "CANDLE*", "ZAROVK*", "BULB*", "TASKA", "ALOBAL", "TABLETY DO*"]],
  ["health", ["PARALEN*", "IBUPROFEN", "IBALGIN", "PARACETAMOL", "VITAMIN*", "NAPLAST*", "PLASTERS", "SIRUP PROTI*", "KAPKY", "LEK", "LEKY", "MEDICINE", "TEPLOMER*", "OBVAZ*"]],
  ["electronics", ["KABEL*", "CABLE*", "USB", "BATERI*", "BATTER*", "SLUCHATK*", "HEADPHONE*", "NABIJE*", "CHARGER*", "MYS", "KLAVESNIC*", "KEYBOARD", "FEN", "HDMI", "ADAPTER*", "TELEFON*"]],
  ["clothing", ["TRICK*", "T-SHIRT*", "SHIRT*", "KALHOT*", "TROUSERS", "JEANS", "DZINY", "PONOZK*", "SOCKS", "BUNDA", "JACKET", "MIKIN*", "HOODIE", "SVETR*", "SWEATER", "BOTY", "SHOES", "SUKNE", "SATY", "DRESS", "CEPICE", "RUKAVICE"]],
  ["transport", ["JIZDENK*", "JIZDNE", "TICKET*", "BENZIN*", "NAFTA", "NATURAL 95", "DIESEL", "PETROL", "FUEL", "PARKOVNE", "PARKING", "TAXI", "MYTI VOZU"]],
  ["restaurant", ["MENU", "POLEVKA DNE", "SOUP", "SVICKOVA", "SMAZENY SYR", "RIZEK*", "GULAS*", "BURGER*", "PIZZA", "CAPPUCCINO", "ESPRESSO", "LATTE", "TOAST", "OBSLUHA", "SPROPITNE", "SERVICE", "TIP", "COUVERT"]],
  ["drinks", ["PIV*", "BEER", "VINO", "WINE", "VODA", "WATER", "DZUS*", "JUICE", "LIMONAD*", "LEMONADE", "KAVA", "COFFEE", "CAJ", "TEA", "COLA", "KOFOL*", "MINERAL*", "SIRUP", "RUM", "VODKA", "GIN", "CIDER"]],
  ["groceries", ["CHLEB*", "CHLEBA", "BREAD", "ROHLIK*", "HOUSK*", "BAGET*", "PECIVO", "VEKA", "MLEK*", "MILK", "MASL*", "BUTTER", "SYR*", "EIDAM*", "CHEESE", "JOGURT*", "YOG*", "TVAROH*", "SMETAN*", "CREAM", "VEJCE", "VAJEC*", "EGG*", "SUNK*", "HAM", "SALAM*", "PAREK*", "PARKY", "KUREC*", "CHICKEN", "VEPR*", "HOVEZ*", "BEEF", "PORK", "RYB*", "FISH", "TUNAK*", "TUNA", "BANAN*", "JABLK*", "APPLE*", "POMERANC*", "ORANGE*", "CITRON*", "LEMON*", "HRUSK*", "RAJCAT*", "TOMATO*", "OKURK*", "CUCUMBER*", "PAPRIK*", "BRAMBOR*", "POTATO*", "CIBUL*", "ONION*", "CESNEK", "MRKEV", "CARROT*", "SALAT*", "SALAD", "RYZE", "RICE", "TESTOVIN*", "PASTA", "SPAGET*", "MOUKA", "FLOUR", "CUKR*", "SUGAR", "SUL", "SALT", "OLEJ*", "OIL", "COKOLAD*", "CHOCOLATE", "SUSENK*", "BISCUIT*", "COOKIE*", "CHIPS*", "CRISPS", "BONBON*", "MED", "HONEY", "KECUP", "HORCICE", "CEREAL*", "MUSLI", "ZMRZLIN*"]],
];

const MERCHANT_KEYWORDS: [Category, string[]][] = [
  ["restaurant", ["RESTAURA*", "HOSPOD*", "HOSTINEC", "KAVARN*", "CAFE", "COFFEE", "BISTRO", "PIZZER*", "PUB", "BAR", "JIDELN*", "CUKRARN*", "KEBAB", "GRILL"]],
  ["drugstore", ["DROGERI*", "PARFUM*", "KOSMETI*", "DRUGSTORE"]],
  ["health", ["LEKARN*", "PHARMACY", "OPTIK*"]],
  ["clothing", ["OBUV", "ODEV*", "TEXTIL*", "FASHION", "SHOES"]],
  ["electronics", ["ELEKTRO*", "ELECTRO*"]],
  ["transport", ["CERPACI*", "BENZIN*", "PETROL", "TAXI", "DOPRAV*", "DRAHY"]],
  ["household", ["DOMACI POTREBY", "ZELEZARSTVI", "NABYTEK", "HARDWARE"]],
  ["groceries", ["POTRAVIN*", "SUPERMARKET", "PEKARN*", "BAKERY", "REZNICTVI", "MASO", "GROCER*", "OVOCE"]],
];

export function categorise(itemName: string, merchant: string | null): Category {
  const merchantCategory = merchant ? firstMatch(MERCHANT_KEYWORDS, merchant) : undefined;
  // Coffee bought in a café is eating out, not shopping for drinks.
  if (merchantCategory === "restaurant") return "restaurant";
  return firstMatch(ITEM_KEYWORDS, itemName) ?? merchantCategory ?? "other";
}

function firstMatch(rules: [Category, string[]][], text: string): Category | undefined {
  // Spaces around the words make " TEA " match a whole word and " PIV" the start of one.
  const words = ` ${plain(text).replace(/[^A-Z0-9-]+/g, " ").trim()} `;
  return rules.find(([, keywords]) =>
    keywords.some((keyword) => words.includes(keyword.endsWith("*") ? ` ${keyword.slice(0, -1)}` : ` ${keyword} `)),
  )?.[0];
}
