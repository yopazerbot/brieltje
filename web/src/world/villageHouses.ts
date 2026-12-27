import * as THREE from 'three';

/**
 * The hand-made houses among the generated ones: each a Blender model of our own (tools/village_houses_b1.py, _b2,
 * _b3, _b4, _b5, _b6, _b7, _b8, _b9, _b10, _b11, _b12, _b13, _b14, _b15, _b16, _b17, _b18, _b19, _b20, _b21, _b22, _b23, _b24, _b25, _b26, _b27, _b28, _b29, _b30) at /models/<name>.glb, standing in for one generated house (its root's `replaces`: the outline of that house's
 * wall blocks, which stay in the data for walking into and for the server). A name is added here in the commit that
 * adds its file (villageHouses.test.mjs checks that every listed file is there and stands in properly): a missing file
 * would still leave the generated house standing, but every load would fetch it for nothing. Each is named by its
 * spot in the model's metres, never by an address.
 *
 * `reach`: metres within which it is drawn (Infinity: as far as its tiles; 350: as the far tiles out east). Its small
 * parts (the meshes whose names end `_small`: frames, gutters, gates) are drawn within SMALL m.
 */
export const VILLAGE_HOUSES: readonly (readonly [name: string, reach: number])[] = [
  ['vh_farm', Infinity], // x -326.9, z -896.6: a whitewashed farmhouse with its yard gate
  ['vh_gable_house', Infinity], // x -143.6, z -1092.0: a brick house of the 1930s with clipped gables
  ['vh_arch_villa', Infinity], // x -46.7, z -1089.5: a buff villa of the 1950s with arched windows
  ['vh_white_bungalow', Infinity], // x 39.7, z -1050.1: a white bungalow of the 1960s
  ['vh_fermette', Infinity], // x 287.4, z -836.2: a villa in farmhouse style with a low dark wing (tools/village_houses_b2.py)
  ['vh_red_villa', Infinity], // x 316.4, z -821.9: a tall red villa of the 1920s with white bands and a bay window
  ['vh_fork_house', Infinity], // x 588.0, z -890.2: a brick house of the 1960s under a hipped roof, its garage in front
  ['vh_old_farm', 350], // x 677.6, z 308.9: an old brick farm, its house, barn and wing on the way to the Sparrenhof (tools/village_houses_b3.py)
  ['vh_seventies', 350], // x 695.0, z 418.9: a dark brick house of the 1970s and the narrow house joined to it
  ['vh_hedge_bungalow', 350], // x 695.4, z 590.7: a low bungalow of the 1970s behind a beech hedge
  ['vh_cottage', 350], // x 1629.1, z -364.2: an old rendered cottage with a round window in its gable, past Molenhoek's end
  ['vh_solar_house', 350], // x -200.2, z -1194.5: a modern buff house with solar panels, across from the football ground (tools/village_houses_b4.py)
  ['vh_steep_gable', 350], // x -201.2, z -1213.3: a red brick house under a steep gable with a chimney at its top
  ['vh_hip_bungalow', 350], // x -191.4, z -1164.7: a white bungalow of the 1970s under a hipped roof
  ['vh_tall_gable', 350], // x -147.0, z -1157.3: a tall rosy brick house with clipped gables and a front gable over a bay
  ['vh_hip_single', 350], // x 494.5, z -657.1: a buff bungalow under an orange-red hipped roof, behind the church (tools/village_houses_b5.py)
  ['vh_ivy_cottage', 350], // x 451.5, z -692.3: an ivy-grown cottage under pantiles and the white farm building behind it
  ['vh_white_modern', 350], // x 412.0, z -667.0: a modern white brick house, a dark brick band with its garage
  ['vh_buff_hip', 350], // x 428.6, z -678.9: a buff brick house of two storeys under a hipped roof
  ['vh_pale_gable', 350], // x 399.5, z -651.1: a pale brick house with a steep front gable
  ['vh_red_chimneys', 350], // x 376.8, z -590.2: a tall red brick house, its gable to the street, two chimneys
  ['vh_pale_hip', 350], // x 506.9, z -724.8: a modern pale brick house under a hipped roof, its lower wing with the garage, north of the church (tools/village_houses_b6.py)
  ['vh_round_villa', 350], // x 126.0, z -1048.2: a red brick villa of the 1930s, a rounded corner and a hipped roof, on the long street from the football ground (tools/village_houses_b7.py)
  ['vh_chapel_house', 350], // x 143.2, z -994.2: a pale brick house with two pointed dormers and a small wayside chapel by the street
  ['vh_front_gable', 350], // x 200.5, z -959.4: a red brick house, its steep gable to the street over a grey clad ground floor
  ['vh_white_dormer', 350], // x 193.2, z -969.5: a white rendered house with a band of dormer windows, beside the red one
  ['vh_buff_bungalow', 350], // x 246.1, z -919.5: a buff bungalow under a hipped brown roof, a low wall and white shrubs in front
  ['vh_garage_gable', 350], // x 276.6, z -875.3: a warm brick house, its gable to the street, a garage wing beside it
  ['vh_chimney_gable', 350], // x 603.0, z -814.3: a red brick house, its gable toward the square with a chimney, its garage under ivy, south of the church square (tools/village_houses_b8.py)
  ['vh_arch_bungalow', 350], // x 606.4, z -830.0: a grey-brown bungalow with arched windows, a taller buff part with solar panels and the red house joined to it
  ['vh_balcony_gable', 350], // x 611.0, z -845.4: a red brick house, its steep gable to the street with an iron balcony
  ['vh_narrow_house', 350], // x 615.6, z -856.6: a narrow dark red house, white stone heads with ears over its windows
  ['vh_shop_wing', 350], // x 618.0, z -804.5: a red brick house and a single storey of old brick with a shop window beside it
  ['vh_brick_pair', 350], // x 629.4, z -840.0: a pair, one half red with a white garage door and a chimney, the other grey-brown with a round-arched door
  ['vh_rose_gable', 350], // x 645.0, z -856.0: a storey and a half of rosy brick, its steep gable to the street, past the bend south of the square (tools/village_houses_b9.py)
  ['vh_grey_cube', 350], // x 647.5, z -875.0: a modern house of pale grey brick in two flat-roofed boxes behind a screen of clipped trees
  ['vh_tudor_villa', 350], // x 650.8, z -893.3: a villa in the English cottage style, cream render between dark timbers over brick, a tall chimney
  ['vh_green_doors', 350], // x 606.5, z -918.6: an orange-red bungalow, a round-arched green door and a wide arched garage door of green boards
  ['vh_flat_bungalow', 350], // x 606.0, z -953.0: a long flat-roofed bungalow of tan brick under a white fascia, its garages set back
  ['vh_court_farm', 350], // x 413.4, z -779.8: an old brick farm round a yard on the main street west of the school (tools/village_houses_b10.py)
  ['vh_corner_barn', 350], // x 383.0, z -783.0: a low brick barn at the farm's corner, its gable to the street
  ['vh_shutter_manor', 350], // x 432.0, z -720.0: a tall white house with louvred shutters and a bell turret, its wing and garage
  ['vh_slate_bungalow', 350], // x 470.0, z -702.0: a white bungalow under a hipped slate roof
  ['vh_white_barn', 350], // x 320.0, z -848.0: a white rendered cottage and its barn under one roof where the main street bends at its west end (tools/village_houses_b11.py)
  ['vh_header_house', 350], // x 331.0, z -845.0: a yellow brick house beside it, courses of bricks on end over its windows
  ['vh_arch_band', 350], // x 343.0, z -839.0: a red brick house, its ground floor under shallow arches in a yellow band, its side gables rendered (until 24 Dec 2026 an older model of the same house, vh_terrace, stood in it, and the two flickered through each other)
  ['vh_roller_house', 350], // x 354.0, z -834.0: a buff brick house under a flat cornice, roller shutters let down over its windows
  ['vh_slate_side', 350], // x 362.0, z -834.0: a brown-buff brick house with a garage, its gable toward the drive hung with slates
  ['vh_garden_farm', 350], // x 396.0, z -847.0: a farmhouse of buff brick behind its garden, a chimney on each gable, a wing with two arched doors (tools/village_houses_b12.py)
  ['vh_veranda_house', 350], // x 345.0, z -795.0: a white house with a gable over a small balcony and a veranda, its pale rendered garage in front
  ['vh_black_cube', 350], // x 337.0, z -810.0: a flat-roofed house of grey brick and black boards, its upper floor over the carport
  ['vh_steel_shed', 350], // x 366.0, z -791.0: a shed of mauve steel sheets with a roller door in its gable
  ['vh_cart_shed', 350], // x 389.0, z -730.0: the farm's cart shed on the lane behind it, open along its side under brown sheets on dark red steel posts (tools/village_houses_b13.py)
  ['vh_rustic_gable', 350], // x 586.0, z -715.0: a rustic red brick house, its gable to Kapellenhoek, a black-clad annex (tools/village_houses_b14.py)
  ['vh_new_beige', 350], // x 618.0, z -705.0: a narrow new house of pale grey-beige brick, a tall glazed strip over its door
  ['vh_dark_cube', 350], // x 608.0, z -687.0: a flat-roofed house of dark grey long bricks, a deep opening in its upper floor
  ['vh_white_gable', 350], // x 600.0, z -684.0: a new house of pale grey-white long bricks, its steep gable to Kapellenhoek
  ['vh_grey_barns', 350], // x 571.0, z -889.0: farm buildings round a yard behind a red brick house on Stefaan Glorieuxstraat (tools/village_houses_b15.py)
  ['vh_arch_door', 350], // x 307.0, z -875.0: a buff brick house with a round-arched doorway in pale stone and a bay window over a canopy
  ['vh_stepped_red', 350], // x 287.0, z -906.0: a narrow red brick house under a flat roof with a white fascia, a crow-stepped parapet beside it (tools/village_houses_b16.py)
  ['vh_arch_barn', 350], // x 292.0, z -916.0: a tall buff brick house behind it, its eaves to the street, a round-arched barn door (tools/village_houses_b17.py)
  ['vh_garage_pair', 350], // x 263.0, z -959.0: a red brick house with a small steep gable and stone surrounds, joined to a buff brick one with a black garage door
  ['vh_band_arches', 350], // x 228.0, z -990.0: an old red brick house, arches and bands of yellow brick, a white cornice on brackets
  ['vh_timber_box', 350], // x 237.0, z -989.0: a near-black brick house with a box of timber slats over its garage
  ['vh_brown_cube', 350], // x 249.0, z -988.0: a flat-roofed house of dark brown brick in two blocks, the lower one set back
  ['vh_carport_hip', 350], // x -150.0, z -1031.0: an old pink brick house under a hipped roof, a timber carport beside it, by the football ground (tools/village_houses_b18.py)
  ['vh_cornice_pink', 350], // x -99.0, z -1032.0: an old pale pink brick house with a white cornice on dentils and grey stone round its openings
  ['vh_solar_pair', 350], // x -129.0, z -1145.0: a new pair under one roof with solar panels, one half red brick, the other grey with a tall strip of glass
  ['vh_new_row', 350], // x -197.0, z -996.0: a new row of three, the middle of pale beige brick, the ends with white rendered parts and garages under a low roof
  ['vh_ribbon_box', 350], // x -101.0, z -1037.0: a modern house beside the cornice house, near-black brick below, pale grey above with a band of windows, a steep roof behind (tools/village_houses_b19.py)
  ['vh_black_clad', 350], // x -102.8, z -1079.7: a new house in black boards, an upper floor of dark brown long bricks, a roof of solar panels
  ['vh_farm_pair', 350], // x -108.0, z -1133.0: a new pair on the corner, one half old red brick in the farmhouse style, the other pale grey with wide windows
  ['vh_ivy_red', 350], // x -204.7, z -1025.8: an old red brick house on the pavement, its gable under ivy, past the football ground (tools/village_houses_b20.py)
  ['vh_white_cottage', 350], // x -88.7, z -1101.3: an old white painted cottage, its gable to the street with a coping and a chimney
  ['vh_two_tone', 350], // x -126.0, z -1026.0: buff brick below, dark brown above under a low hipped roof, a long low wing with a canopy
  ['vh_low_hip', 350], // x -216.0, z -978.0: a buff brick bungalow under a hipped roof of dark tiles
  ['vh_glass_gable', 350], // x -111.5, z -1006.4: a new pale buff house, a front gable glazed from the ground up, solar panels (tools/village_houses_b21.py)
  ['vh_double_door', 350], // x -100.0, z -990.0: a red brick house under a hipped roof with a white cornice, a double door, a white garage
  ['vh_red_garage', 350], // x -88.0, z -1015.0: a rustic red brick house, a door in a grey stone surround, its garage wing in front
  ['vh_stone_villa', 350], // x -64.5, z -996.4: a villa of buff rustic brick under a steep red-brown roof, a coped wall dormer, an arched garage door and a gabled wing (tools/village_houses_b22.py)
  ['vh_white_hall', 350], // x 596.8, z -788.3: a hall of white painted brick, its low gable to the street with a wide opening, by the church square
  ['vh_white_long', 350], // x 612.5, z -780.2: a long bungalow of white painted brick behind its hedge, dark roofs in steps, green gutters
  ['vh_arch_garages', 350], // x -244.8, z -999.8: a long house of brown-buff rustic brick, two round-arched garage doors under a hipped end with solar panels (tools/village_houses_b23.py)
  ['vh_dark_gable', 350], // x -297.7, z -946.7: a long house of dark red-brown brick, its steep gable to the street
  ['vh_solar_gable', 350], // x 356.4, z -582.1: a house of mottled rosy brick under a roof hipped at one end and gabled at the other, solar panels, north of the church
  ['vh_fermette_pair', 350], // x 313.0, z -565.0: a pair in the farmhouse style of pale rustic brick under one roof of red-brown tiles, a gabled dormer on each half, on Kerkhofstraat (tools/village_houses_b24.py)
  ['vh_taupe_house', 350], // x 665.6, z 251.8: a house on the pavement rendered in taupe under black tiles, its south gable askew, on the road out to the Sparrenhof
  ['vh_buff_flats', 350], // x 725.1, z 536.8: a block of flats of two storeys in buff brick under a hipped roof with three roof windows, a tall strip of glass over its door
  ['vh_white_gable_cottage', 350], // x 629.5, z 70.8: an old cottage of white painted brick over a black plinth, its steep gable to Kapellenhoek
  ['vh_white_cube', 350], // x -109.6, z -1049.9: a white rendered house under a flat roof, a tall narrow recess in its plain front with a dark door at its foot (tools/village_houses_b25.py)
  ['vh_brown_wing', Infinity], // x 237.0, z -942.2: a brown brick house on the pavement with a wing and long sheds behind (tools/village_houses_b26.py)
  ['vh_timber_entry', Infinity], // x 262.7, z -827.6: a flat-roofed house of buff brick with a timber-clad entry
  ['vh_gallery_house', 350], // x 602.8, z -54.6: a brown brick house whose long roof runs down over a gallery on posts
  ['vh_long_roof', 350], // x 598.6, z -76.9: a buff house with a garage in its front and a long roof to its back
  ['vh_arched_bay', 350], // x 1282.9, z -458.2: a buff brick house on Molenhoek's far stretch, a tall front gable with an arched window over its door (tools/village_houses_b27.py)
  ['vh_red_oculus', 350], // x 516, z -254: orange-red brick at the bend, an arched white door under a round window, a lean-to with grey doors (tools/village_houses_b28.py)
  ['vh_low_cottage', 350], // x 525, z -253: beside it a low white cottage, a black foot, dark shutters, old pantiles (tools/village_houses_b28.py)
  ['vh_red_gable', 350], // x 557, z -56: a red-brown brick gable by the road, a porch in the wall, a garden of box hedges in a cross (tools/village_houses_b28.py)
  ['vh_long_farm', 350], // x 556, z -42: the long grey-buff farmhouse joined to it under one orange tile roof (tools/village_houses_b28.py)
  ['vh_red_doors', 350], // x 576, z 21: buff-brown brick, two arched dark red garage doors under a front gable, trees trained flat (tools/village_houses_b28.py)
  ['vh_front_chimney', 350], // x 561, z -138: a grey-brown bungalow over steps, a broad chimney in its front wall (tools/village_houses_b28.py)
  ['vh_topiary_hip', 350], // x 593, z 81: a long bungalow under a great hipped roof, clipped cones and balls before it (tools/village_houses_b28.py)
  ['vh_ochre_band', 350], // x 611, z 108: grey render and a steep roof out over the front on a post, an ochre band over dark windows (tools/village_houses_b28.py)
  ['vh_niche_gable', 350], // x 736, z 594: a gable of orange-brown brick on the pavement, black beams, a small three-cornered niche (tools/village_houses_b29.py)
  ['vh_three_bay', 350], // x 737, z 604: beside it a village house of dark red-brown brick, a white cornice, a chimney on each gable (tools/village_houses_b29.py)
  ['vh_grey_barn', 350], // x 738, z 614: a small rendered barn, dark boarded doors under one long beam (tools/village_houses_b29.py)
  ['vh_timber_arch', 350], // x 727, z 473: pale mixed brick, a great round-arched timber door, an oval window (tools/village_houses_b29.py)
  ['vh_dark_band', 350], // x 735, z 467: joined to it a block of dark grey brick, a strip of windows over a black garage door (tools/village_houses_b29.py)
  ['vh_timber_cube', 350], // x 717, z 520: two homes in a white cube, silvered boards on the ground floor, a canopy (tools/village_houses_b29.py)
  ['vh_red_pair', 350], // x 707, z 496: a pair under one hipped roof, half brown and half red, a low white fence (tools/village_houses_b29.py)
  ['vh_corner_cream', 350], // x 689, z 459: a low cream house with a cut-off corner under a steep dark roof (tools/village_houses_b29.py)
  ['vh_long_cottage', 350], // x 700, z 461: joined to it a cottage of pale mixed brick, deep beige windows, timber garage doors (tools/village_houses_b29.py)
  ['vh_white_shutters', 350], // x 672, z 465: brown-grey brick, white shutters, dark red beams, flower boxes (tools/village_houses_b29.py)
  ['vh_two_garages', 350], // x 769, z 662: grey-buff brick, two dark red garage doors, a balcony, a hedge on a low wall (tools/village_houses_b29.py)
  ['vh_gabion_pair', 350], // x 698, z 659: a flat-roofed pair in pale brick, boxes of timber slats, a wall of stones in wire (tools/village_houses_b29.py)
  ['vh_red_slot', 350], // x 715, z 462: narrow and dark red, one tall slot of a window over black ribs (tools/village_houses_b29.py)
  ['vh_corner_dormer', 350], // x 754, z 466: a brown gable with brown shutters, a long white dormer on the yard side (tools/village_houses_b29.py)
  ['vh_hedge_long', 350], // x 765, z 479: joined to it a low house of pale red-brown brick behind a tall hedge (tools/village_houses_b29.py)
  ['vh_side_dormers', 350], // x 742, z 498: a tall gable of rosy grey-brown brick, two dormers on each slope, a chimney down its front (tools/village_houses_b30.py)
  ['vh_blue_doors', 350], // x 758, z 502: long and low in pale brick, a black roof with clipped gables, bright blue doors (tools/village_houses_b30.py)
  ['vh_strip_hip', 350], // x 780, z 505: modern, pale rose-grey brick, a dark strip of windows under wide wooden eaves (tools/village_houses_b30.py)
  ['vh_yellow_gable', 350], // x 797, z 508: a bungalow of yellow brick, toothed dark bricks round its door, grasses (tools/village_houses_b30.py)
  ['vh_stone_stack', 350], // x 814, z 507: a tan bungalow, a broad chimney of ochre and dark stones up its gable (tools/village_houses_b30.py)
  ['vh_metal_cube', 350], // x 838, z 504: a box of dark standing-seam metal, one long strip of windows, black gravel (tools/village_houses_b30.py)
  ['vh_hip_cottage', 350], // x 748, z 621: a square cottage of red-brown brick, three white windows, a dark hipped roof (tools/village_houses_b30.py)
  ['vh_painted_gable', 350], // x 742, z 636: a steep white painted gable on the pavement, iron wall anchors, a black iron gate (tools/village_houses_b30.py)
  ['vh_orange_brick', 350], // x 746, z 645: orange brick under white shutters, a lower garage, slates on the gable over it (tools/village_houses_b30.py)
  ['vh_pale_villa', 350], // x 682, z 522: a villa of whitish brick, broad brown hipped roofs, a stone frame round the door (tools/village_houses_b30.py)
  ['vh_black_band', 350], // x 732, z 682: a white modern house behind a garden wall, black slats before the upper windows (tools/village_houses_b30.py)
  ['vh_tile_cottage', 350], // x 729, z 717: a long whitewashed cottage under old pantiles, an arched door and garage (tools/village_houses_b30.py)
  ['vh_long_pair', 350], // x 726, z 656: a long flat-roofed pair in brown-grey brick, boxes of dark slats, trained trees (tools/village_houses_b30.py)
  ['vh_farm_barn', 350], // x -225.0, z -968.0: the long white barn of a farm, its gable to the street (tools/village_houses_b31.py)
  ['vh_ivy_front', 350], // x -236.0, z -961.0: the house of that farm under ivy, an arched gate beside it
  ['vh_cream_front', 350], // x -243.0, z -957.0: a tall narrow house of cream painted brick
  ['vh_glass_porch', 350], // x -227.0, z -1017.0: a white bungalow under black hipped roofs, a bulging wall of glass bricks
  ['vh_quoin_corner', 350], // x -266.0, z -966.0: an old brick cottage on the corner under slates
  ['vh_pointed_gable', 350], // x -271.0, z -932.0: a long orange-red house, a pointed gable over its oak door
  ['vh_grey_slab', 350], // x -283.0, z -917.0: a tall plain house of long pale grey bricks
  ['vh_four_dormers', 350], // x -141.0, z -1052.0: the long corner house with four white dormers
  ['vh_stone_dormer', 350], // x -154.0, z -1083.0: a tall rosy house, a stone dormer over its front door
  ['vh_clinker_solar', 350], // x -202.0, z -1054.0: a beige villa under low violet-brown roofs, solar panels over its garage
  ['vh_balcony_hip', 350], // x -187.0, z -1069.0: a square villa with a loggia under a wide hipped roof
  ['vh_corner_plaster', 350], // x -125.0, z -1067.0: a low house of worn white plaster on the corner
  ['vh_tile_villa', 350], // x 1308.0, z 244.0: a yellow-beige villa under low hipped roofs, two white arched garage doors, the junction in Blekte (tools/village_houses_b32.py)
  ['vh_gable_drive', 350], // x 1312.0, z 222.0: a long taupe house, a wide dark garage door in its plain gable
  ['vh_brick_manor', 350], // x 1260.0, z 233.0: an orange-red manor under dark hipped roofs, its coach house beside it, brick piers and a beech hedge
  ['vh_black_slot', 350], // x 1264.0, z 265.0: long grey bricks, a tall slit of glass and a niche clad in black
  ['vh_glazed_red', 350], // x 1268.0, z 258.0: its red brick neighbour under black glazed tiles, a picket fence
  ['vh_black_shutters', 350], // x 1268.0, z 174.0: a long low pale cottage right on the road, black louvred shutters
  ['vh_sandstone_bands', 350], // x 1299.0, z 171.0: an L of mottled brick with sandstone bands on the corner, a chimney with a metal hood
  ['vh_green_shutters', 350], // x 1296.0, z 272.0: a red-brown gable to the junction, cream shutters edged in green
  ['vh_corner_pane', 350], // x 1352.0, z 213.0: a new taupe pair under one hipped roof, windows round its corners
  ['vh_two_arches', 350], // x 1357.0, z 175.0: a whitewashed barn front with two tall arched doors, a brick house across behind it
  ['vh_flower_sill', 350], // x 1375.0, z 181.0: a narrow tall house of dark red brick, geraniums on its sill
  ['vh_chimney_dormer', 350], // x 1373.0, z 220.0: a pink-beige house, a tall chimney and a brick dormer through its front slope
  ['vh_brown_long', 350], // x 1338.0, z 168.0: a long low brown house, its shutters closed, behind a purple beech hedge
  ['vh_white_stack', 350], // x 633.0, z 42.0: a white rendered bungalow under grey corrugated sheets, a brick chimney up its front, by the main street (tools/village_houses_b33.py)
  ['vh_lattice_wall', 350], // x 629.0, z 26.0: its white painted neighbour on the corner, a screen of open white blocks between them
  ['vh_garage_arch', 350], // x -386.0, z -864.0: a long grey-beige house, a wide arched garage door under a flatter slope, at the west side of the village
  ['vh_arch_porch', 350], // x -406.0, z -856.0: a white house under black tiles, a pointed gable with an arched window over its glass porch
  ['vh_dark_panels', 350], // x -364.0, z -831.0: a beige house, dark brick panels over and under its wide windows
  ['vh_plaster_red', 350], // x -380.0, z -827.0: a pair, beige render beside red brick with a bent iron balcony
  ['vh_cream_mixed', 350], // x -403.0, z -815.0: a pair, a flat cream front beside a mottled upper storey over a pale ground floor
  ['vh_flat_twins', 350], // x -420.0, z -803.0: a flat-roofed pair under a thick white edge, four pots on one broad chimney
  ['vh_box_parterre', 350], // x -439.0, z -798.0: a flat-roofed pair, yellow brick and cream paint, behind clipped box
  ['vh_red_peaks', 350], // x -460.0, z -775.0: a red pair of the 1930s with a steep gable at each end
  ['vh_corner_cottage', 350], // x -497.0, z -797.0: a low white cottage on the corner of a lane, a small brick barn behind it
  ['vh_slant_windows', 350], // x -341.0, z -891.0: a beige gable whose windows slope with its roof, a three-sided brick pier
  ['vh_louvre_villa', 350], // x -360.0, z -886.0: a wide low villa under a dark hipped roof, dark louvred shutters beside its arched windows
  ['kapellenhoek_home', 350], // x 616.5, z -352.6: home 4, the brick house on Kapellenhoek (tools/kapellenhoek_home.py, world/walkIn.ts)
  ['fb_stables_1255', 350], // x 1254.8, z -569.5: a cow stable of three halls with an open bay (tools/farm_buildings.py)
  ['fb_shed_31', 350], // x 30.5, z -956.4: a long machine shed with an open bay
  ['fb_barn_537', 350], // x 536.5, z 102.5: a dark red sheet barn
  ['fb_store_1399', 350], // x 1399.1, z 326.9: a tall storage hall on concrete push walls
  ['fb_pair_1170', 350], // x 1173.7, z 470.6: a cow stable and a machine shed across a yard
  ['fb_stable_m12', 350], // x -11.7, z -752.8: an older brick stable with a corrugated roof
  ['fb_hall_1030', 350], // x 1033.2, z 47.7: a storage hall, its lean-to and an older brick wing
  ['cemetery', 350], // x 420.1, z -625.6 (its gate): the village cemetery behind the church, standing in for no house (tools/cemetery.py)
  ['friends_house', 350], // x -430.7, z -388.2: the friends' house, a pale grey brick flat-roofed house on open ground by the country road west of Briel, standing in for no house (tools/friends_house.py)
  ['molenhoek_home', 350], // x 1290.2, z -415.4: a long brick house of one and a half storeys on Molenhoek, two dormers in its roof, its garage forward under a gable, a canopy and a conservatory behind; stands in for one house, which the street model drew plain (tools/molenhoek_home.py)
];

/**
 * The data's wall blocks that a model switches off (its root's `blocksOff`: the cart shed, open along its side, in
 * tools/village_houses_b13.py): a block whose outline is the first ring of such a model's `replaces` is not solid
 * either (it is never drawn: world/withoutLandmarks.ts), and the model's own `blocks` stand for its walls. Every other
 * model keeps its data block for walking into. The zombies' grid and the server still see the data block: a
 * `blocksOff` model inside a Zombies place would give players a spot the zombies can't path into.
 */
export function switchedOff(models: readonly THREE.Object3D[]): (block: { p: [number, number][][] }) => boolean {
  const rings = models.filter((m) => m.userData.blocksOff).map((m) => (m.userData.replaces as [number, number][][] | undefined)?.[0]).filter((r) => !!r);
  const same = (a: [number, number][], b: [number, number][]) =>
    a.length === b.length && a.every(([x, z], i) => Math.abs(x - b[i][0]) < 0.02 && Math.abs(z - b[i][1]) < 0.02);
  return (block) => rings.some((ring) => same(block.p[0], ring));
}

/** m: the houses' small parts are drawn within this */
const SMALL = 120;
/** m: and the leaves on their greenery (world/greenLeaves.ts, whose sprigs are gone there) */
const LEAVES = 65;

/**
 * Hide a loaded model beyond its reach, as the village's tiles: a hand-made house by its reach in VILLAGE_HOUSES and
 * its small parts within SMALL m. False for any other model (the caller tracks it as before).
 */
export function trackVillageHouse(tiles: { track(object: THREE.Object3D, box?: THREE.Box3, reach?: number): void }, model: THREE.Object3D): boolean {
  const entry = VILLAGE_HOUSES.find(([name]) => name === model.userData.landmark);
  if (!entry) return false;
  model.updateWorldMatrix(true, true);
  tiles.track(model, undefined, entry[1]);
  model.traverse((o) => {
    if (o.name === 'vh_leaves') tiles.track(o, new THREE.Box3().setFromObject(o), LEAVES);
    else if ((o as THREE.Mesh).isMesh && o.name.endsWith('_small')) tiles.track(o, new THREE.Box3().setFromObject(o), Math.min(SMALL, entry[1]));
  });
  return true;
}
