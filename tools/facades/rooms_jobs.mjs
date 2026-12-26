// Prompts of the generated pictures behind the windows. Writes the job lists for tools/gen_image.mjs (they cost money: about $0.02 a picture, delete one file to redo it).
//   node tools/facades/rooms_jobs.mjs  -> .shots/gen/rooms_jobs.json, .shots/gen/display_jobs.json (only the pictures that are not there yet)
//   node tools/gen_image.mjs --batch .shots/gen/rooms_jobs.json
//   node tools/in_slot.mjs node tools/facades/bake_rooms.mjs
import fs from 'node:fs';
/** layer order of the array texture = shop kind (see KIND in src/world/buildings/plan.js); flats follow at 28 */
export const ROOMS = [
  ['empty', 'an empty shop to let: bare dusty room, stained grey walls with holes and cable ends, old parquet, a ladder, two paint buckets, cardboard boxes, one bare neon tube on the ceiling'],
  ['bakery', 'a small bakery: long glass counter with bread and burek across the middle of the room, shelves of loaves on the back wall, warm hanging lamps, tiled floor'],
  ['clothes', 'a small fashion boutique: clothes rails along both side walls, folded knitwear on a low wooden table in the middle, back wall with hanging coats and a tall mirror, pale oak floor, white ceiling with track spotlights'],
  ['cafe', 'a traditional coffee house: small round marble tables with bentwood chairs, dark wood bar with an espresso machine and bottles at the back wall, brass lamps, chequered floor'],
  ['bank', 'a modern bank branch: white and grey service desks with screens and chairs, frosted glass partition, back wall with wood panels, potted plant, grey carpet, square ceiling light panels'],
  ['pharmacy', 'a pharmacy: white counter with two tills across the middle, white shelves full of small medicine boxes covering the back wall and the side walls, light green accents, glossy pale floor, bright white light'],
  ['books', 'a bookshop: tall dark wooden shelves full of books on the back wall and both side walls, a table with stacks of books in the middle, warm lamps, wooden floor'],
  ['grocery', 'a small neighbourhood grocery: shelves of tins, bottles and packets on the side walls, one low gondola shelf in the middle, drinks fridge at the back, till counter, beige tiled floor, white neon light'],
  ['hairdresser', 'a hairdresser: three chairs facing mirrors along the left side wall, wash basins at the back wall, shelf with bottles, light grey floor, white walls, round ceiling lamps'],
  ['optician', 'an optician: glasses on backlit white wall shelves on the back wall and side walls, two small consulting tables with mirrors and stools in the middle, pale wood floor'],
  ['phones', 'a mobile phone shop: white display tables with phones and tablets, back wall with accessories on hooks, one wall in strong blue, grey floor, bright ceiling light lines'],
  ['kiosk', 'a tobacconist and newspaper shop: narrow room with newspaper and magazine racks on both side walls, a counter with sweets and lighters across the middle, cigarette shelf on the back wall, linoleum floor, neon light'],
  ['jeweller', 'an old jeweller: glass cabinets with necklaces and watches along both side walls, dark wood counter with a glass top across the middle, dark green back wall with wall clocks, warm spotlights, carpet'],
  ['butcher', 'a butcher: long refrigerated glass counter with meat and sausages across the middle, white tiled walls, hams and salami hanging on a steel rail at the back wall, red strip along the wall, tiled floor, cool white light'],
  ['florist', 'a flower shop: buckets of cut flowers on wooden steps along the back wall, potted plants on both sides and on the floor, a wooden work table in the middle, green wall, stone floor'],
  ['antiques', 'an antique and art shop: gilt framed landscape paintings on the walls, an old chest of drawers, two armchairs, a chandelier, porcelain on a table, dark red walls, herringbone parquet'],
  ['shoes', 'a shoe shop: shoes on lit wooden wall shelves on the back wall and both side walls, two low benches in the middle, shoe boxes, beige carpet, ceiling spots'],
  ['restaurant', 'a Mediterranean tavern: tables with white and blue cloths, wine glasses and wooden chairs, stone back wall with an open brick oven and wine shelves, wooden beams on the ceiling, terracotta floor, warm light'],
  ['travel', 'a travel agency: two desks with computers and visitor chairs, back wall with large photographs of islands and sea, racks with brochures on the side walls, light floor, white ceiling'],
  ['wine', 'a wine and delicatessen shop: wooden racks with wine bottles covering the back wall and side walls, a barrel table in the middle, hanging ham and cheese on a counter, dark floor, warm spotlights'],
  ['household', 'a hardware and household shop: crowded shelves with pots, lamps, buckets, fabrics and tools on all walls, a wooden counter in the middle, old linoleum floor, neon light'],
  ['greengrocer', 'a greengrocer: slanted wooden crates of tomatoes, peppers, grapes, apples and lettuce along both side walls and the back wall, scales on a small counter, chalk white walls, concrete floor'],
  ['bar', 'a dim evening bar: long bar counter with stools across the back, shelves of bottles lit from behind, dark blue walls, brick side wall, small hanging lamps, dark wooden floor'],
  ['office', 'a small law office: desk with papers and a computer, two chairs, bookcase with binders on the back wall, a filing cabinet, window blinds folded, grey carpet, plain white ceiling lamp'],
  ['fastfood', 'a pizza and sandwich snack bar: stainless steel counter with a glass display of pizza slices across the middle, pizza oven at the back wall, high tables with stools on one side, red and white tiles, bright light'],
  ['perfumery', 'a drugstore and perfumery: glossy white shelves with coloured bottles and cosmetics on all walls, a make-up table in the middle, pale marble floor, bright light'],
  ['cafe2', 'a modern cafe: light wood tables and grey upholstered benches along the side walls, white bar with a cake display across the back, plants hanging from the ceiling, concrete floor, black pendant lamps'],
  ['clothes2', 'a children\'s and leisure clothes shop: white shelves with folded colourful clothes on the back wall, hanging rails on both sides, a round table with bags in the middle, light grey floor, bright ceiling panels'],
  // flats, looked at from the street; 28..35
  ['living', 'a living room in an old town flat: sofa against the back wall, bookcase, floor lamp that is on, framed pictures, wooden parquet, high white ceiling with a hanging lamp that is on', 1],
  ['kitchen', 'a simple kitchen in a flat: cream cupboards and stove along the back wall, small table with two chairs, fridge at the side wall, hanging lamp that is on, tiled floor', 1],
  ['bedroom', 'a bedroom in a flat: double bed with a patterned cover seen from its foot end, wooden wardrobe at the side wall, bedside lamps that are on, picture above the bed, pale yellow walls', 1],
  ['salon', 'a grandmother\'s sitting room in an Austro-Hungarian house: glass cabinet with porcelain, round table with a lace cloth, armchair, green tiled stove in the corner, chandelier that is on, dark parquet, wallpaper', 1],
  ['study', 'an office room in an old building: two desks with screens, shelves with binders on the back wall, neon ceiling lamps that are on, grey carpet, white walls', 1],
  ['bare', 'an almost empty room under renovation: white patched walls, a stepladder, a door in the back wall, bare light bulb that is on, dusty parquet', 1],
];
export const DISPLAYS = [
  ['bakery', 'wicker baskets with loaves of bread, a tiered stand with croissants and cakes, a glass jar with biscuits, a small bunch of dried wheat'],
  ['clothes', 'three headless white tailor\'s mannequins on stands wearing an autumn coat, a dress and a knitted jumper with trousers, a leather bag on a cube, a pair of boots'],
  ['cafe', 'the backs of three high wooden bar stools in front of a narrow wooden shelf with two coffee cups, a sugar pot, a small plant and a folded newspaper'],
  ['pharmacy', 'neat groups of white and green cosmetic boxes and bottles on low white cubes, a green potted plant, one large blank pastel cardboard stand'],
  ['books', 'books standing upright on small stands and in low stacks with plain coloured covers without any lettering, a globe, a small desk lamp'],
  ['grocery', 'wooden crates with oranges, apples, tomatoes and lemons, a basket with onions, bottles of olive oil, tins without lettering'],
  ['jeweller', 'dark velvet necklace busts with gold and silver necklaces, small velvet cubes with rings and watches, a tiny vase'],
  ['florist', 'zinc buckets with roses, sunflowers and eucalyptus, potted orchids, a lavender pot, a trailing ivy'],
  ['shoes', 'women\'s and men\'s leather shoes, ankle boots and trainers without logos on glass and wood blocks of different heights, two handbags'],
  ['wine', 'wine bottles without labels in small wooden boxes, a small oak barrel, glass decanters, a bowl with grapes, jars of honey'],
  ['household', 'enamel pots, a table lamp, folded striped towels, a coffee maker, ceramic bowls, a watering can'],
  ['office', 'two large potted plants (ficus and sansevieria), a low empty wooden bench and a small blank white cardboard sign stand'],
];
const kinds = process.argv[1]?.endsWith('rooms_jobs.mjs'); if (kinds) {
  fs.mkdirSync('.shots/gen/rooms', { recursive: true });
  const room = ([k, t, flat]) => ({ out: `.shots/gen/rooms/${k}.jpg`, model: 'gpt', size: '1536x1024', prompt: `Photorealistic interior of ${t}. In a Croatian port town, 2026. Photographed straight on through the completely open front of the room, strict one-point perspective, vanishing point exactly in the centre of the picture, all vertical lines vertical, back wall parallel to the picture. The picture frame is exactly the open front of the room, which is ${flat ? '5 m wide, 3.3 m high and 4 m deep' : '6 m wide, 3.6 m high and 5 m deep'}: ceiling, floor and both side walls are visible and run to the picture edges, the back wall is a rectangle filling about the middle 60 percent of the width and height. Even, realistic lighting from its own lamps, natural colours, slightly lived-in, not a luxury showroom. No people, no readable text, no logos, no window frame, no door frame in front, no glass, no reflections.` });
  const disp = ([k, t]) => ({ out: `.shots/gen/rooms/d_${k}.png`, model: 'gpt', size: '1536x1024', prompt: `Shop window decoration photographed exactly from the front at eye height, telephoto, no perspective: ${t}. Everything stands side by side on one straight invisible ground line at the very bottom edge of the picture, spread over the whole width with gaps between the objects, the tallest object reaches ${k === 'clothes' ? 'three quarters' : 'about 40 percent'} of the picture height. Soft daylight from the front. The background, everything behind and between the objects, is one perfectly flat pure magenta colour #FF00FF without any shadow, floor or gradient. No people, no text, no logos.` });
  const todo = l => l.filter(j => !fs.existsSync(j.out)); fs.writeFileSync('.shots/gen/rooms_jobs.json', JSON.stringify(todo(ROOMS.map(room)), null, 1)); fs.writeFileSync('.shots/gen/display_jobs.json', JSON.stringify(todo(DISPLAYS.map(disp)), null, 1)); console.log(todo(ROOMS.map(room)).length, 'rooms,', todo(DISPLAYS.map(disp)).length, 'displays to generate');
}
