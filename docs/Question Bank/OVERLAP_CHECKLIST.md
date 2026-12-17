# Question bank overlap checklist

Made on 16 December 2026 from the 8 banks in `v2/`: Science, Movies & TV, Sports, Geography, Literature, Music, Art & Architecture and History.

## The problem

**207 pairs of questions in different categories test the same fact** (one pair per 58 questions, out of 12,000). Many are word for word, such as "In which city is the Eiffel Tower?" in both Geography and Art & Architecture. In the app this means:

- one match can ask the same thing twice, when both categories are in it;
- a player who answered it in one category can get it again in the other, because repeat tracking works per question.

## The fix

For each pair, one copy stays and the other is replaced by a new question. That is **206 replacements**: Hans Zimmer's Music question overlaps two Movies & TV questions, so one replacement fixes both pairs.

**Which copy stays:** the one in the category the fact belongs to most. Flip any you disagree with.

| Kind of fact | Stays in |
|---|---|
| Which city or country a landmark is in | Geography |
| Which monument or site has an artistic or architectural feature | Art & Architecture |
| Named places: deserts, seas, lakes, mountains, currents, regional winds such as the sirocco | Geography |
| Earth-science terms and processes, plants and animals | Science |
| Facts from books: Harry Potter, Lord of the Rings, Sherlock Holmes, Twilight, The Hunger Games | Literature |
| Composers, singers and songs | Music |
| Films, TV shows and actors | Movies & TV |
| Events, rulers, wars and borders | History |
| Inventors and scientists | Science |
| Olympic history | Sports |

**Each replacement question must:**

- stay in the same category, at the same level;
- keep the same correct letter (A–D), so the letter balance the checker tests still holds;
- use a fact that is in none of the banks (search all of `v2/*.jsonl` for the answer first);
- follow `GENERATION_PROMPT.md`, like every other question.

## Steps

- [x] Replace the 206 questions listed below (17 December 2026; the new questions are in `v2/overlap_work/`, applied with `apply.py`)
- [x] Rebuild each changed category's `.jsonl` and run `python validate_bank.py v2/<file>.jsonl`: PASS, 0 warnings (all 8 banks) (it now compares the file with every other bank, so it fails until that file's replacements are all in)
- [x] Run `python cross_check.py v2`: 0 pairs (the 3 under "Checked, not duplicates" are on its allowlist, `NOT_DUPLICATES`)
- [x] Add the cross-category check to `validate_bank.py`, so every future bank is tested against the others (17 December 2026)
- [ ] Space and Technology banks (still to come): run `cross_check.py` before calling them done. The Science bank already holds 150 space and astronomy questions and 79 on everyday science and technology, so overlap there would be much larger than anything listed here

## Questions to replace

| Category | File | To replace |
|---|---|---|
| Geography | `geography.jsonl` | 66 |
| Art & Architecture | `art.jsonl` | 43 |
| Movies & TV | `movies_tv.jsonl` | 40 |
| Science | `science.jsonl` | 25 |
| History | `history.jsonl` | 18 |
| Music | `music.jsonl` | 12 |
| Literature | `literature.jsonl` | 2 |
| **Total** | | **206** |

Each line: the question to replace, its level and answer, then the copy that stays.

### Geography (66)

- [x] `GEO-L001-Q006` · L1 · What kind of mountain can erupt with lava and ash? → **volcano** · stays as `SCI-L001-Q021` (Science)
- [x] `GEO-L003-Q005` · L3 · What is a huge, slow-moving mass of ice on land called? → **glacier** · stays as `SCI-L006-Q020` (Science)
- [x] `GEO-L003-Q019` · L3 · Which Indian city is the heart of the Bollywood film industry? → **Mumbai** · stays as `MTV-L003-Q018` (Movies & TV)
- [x] `GEO-L003-Q029` · L3 · What is a violent spinning column of air reaching down from a storm cloud? → **tornado** · stays as `SCI-L002-Q020` (Science)
- [x] `GEO-L004-Q027` · L4 · What is a powerful tropical storm in the Atlantic Ocean called? → **hurricane** · stays as `SCI-L003-Q023` (Science)
- [x] `GEO-L005-Q017` · L5 · What is the name of the Inca citadel high in the Andes mountains? → **Machu Picchu** · stays as `HIS-L003-Q022` (History)
- [x] `GEO-L005-Q028` · L5 · What is a tropical cyclone in the western Pacific called? → **typhoon** · stays as `SCI-L015-Q023` (Science)
- [x] `GEO-L005-Q029` · L5 · Which flightless bird lives in large colonies in Antarctica? → **penguin** · stays as `SCI-L002-Q007` (Science)
- [x] `GEO-L006-Q027` · L6 · What is a long, narrow sea inlet between steep cliffs, as found in Norway? → **fjord** · stays as `SCI-L020-Q022` (Science)
- [x] `GEO-L006-Q028` · L6 · What is a giant sea wave usually caused by an undersea earthquake? → **tsunami** · stays as `SCI-L004-Q022` (Science)
- [x] `GEO-L007-Q028` · L7 · What is the cold, treeless biome with permanently frozen subsoil called? → **tundra** · stays as `SCI-L021-Q023` (Science)
- [x] `GEO-L009-Q005` · L9 · What is a ring-shaped coral island around a lagoon called? → **atoll** · stays as `SCI-L022-Q021` (Science)
- [x] `GEO-L009-Q029` · L9 · Which African savanna tree is famous for its huge, swollen trunk? → **baobab** · stays as `SCI-L040-Q010` (Science)
- [x] `GEO-L010-Q028` · L10 · What is the periodic warming of the eastern Pacific that disrupts weather worldwide? → **El Niño** · stays as `SCI-L018-Q021` (Science)
- [x] `GEO-L010-Q030` · L10 · What is a hot spring that periodically shoots water into the air, as at Rotorua? → **geyser** · stays as `SCI-L013-Q021` (Science)
- [x] `GEO-L011-Q017` · L11 · In which Japanese city does the Atomic Bomb Dome stand? → **Hiroshima** · stays as `HIS-L001-Q017` (History)
- [x] `GEO-L011-Q030` · L11 · What is the calm centre of a hurricane called? → **eye** · stays as `SCI-L020-Q021` (Science)
- [x] `GEO-L012-Q030` · L12 · What is ground that stays frozen all year round called? → **permafrost** · stays as `SCI-L017-Q021` (Science)
- [x] `GEO-L014-Q016` · L14 · Which tidal island abbey lies off the coast of Normandy? → **Mont-Saint-Michel** · stays as `ART-L007-Q012` (Art & Architecture)
- [x] `GEO-L014-Q020` · L14 · Which valley near Luxor holds the tombs of pharaohs such as Tutankhamun? → **Valley of the Kings** · stays as `ART-L011-Q018` (Art & Architecture)
- [x] `GEO-L014-Q030` · L14 · What is an icicle-shaped mineral deposit hanging from a cave ceiling called? → **stalactite** · stays as `SCI-L011-Q023` (Science)
- [x] `GEO-L015-Q005` · L15 · What are the giant moving slabs of Earth's crust called? → **tectonic plates** · stays as `SCI-L011-Q022` (Science)
- [x] `GEO-L015-Q020` · L15 · On which island off Cape Town was Nelson Mandela imprisoned for 18 years? → **Robben Island** · stays as `HIS-L004-Q024` (History)
- [x] `GEO-L016-Q007` · L16 · What is molten rock beneath the Earth's surface called? → **magma** · stays as `SCI-L011-Q021` (Science)
- [x] `GEO-L016-Q016` · L16 · Which sail-shaped luxury hotel stands on an artificial island in Dubai? → **Burj Al Arab** · stays as `ART-L006-Q023` (Art & Architecture)
- [x] `GEO-L017-Q019` · L17 · Which medieval stone city gave its name to a modern African country? → **Great Zimbabwe** · stays as `HIS-L007-Q023` (History)
- [x] `GEO-L019-Q016` · L19 · In which London fortress are the Crown Jewels kept? → **Tower of London** · stays as `ART-L007-Q018` (Art & Architecture)
- [x] `GEO-L019-Q017` · L19 · Which ancient Mesopotamian city had the blue-tiled Ishtar Gate? → **Babylon** · stays as `ART-L014-Q015` (Art & Architecture)
- [x] `GEO-L019-Q018` · L19 · Which ancient city near Mexico City has the Pyramid of the Sun? → **Teotihuacan** · stays as `ART-L013-Q009` (Art & Architecture)
- [x] `GEO-L020-Q020` · L20 · Which temples of Ramesses II were moved in the 1960s to escape the rising waters of Lake Nasser? → **Abu Simbel** · stays as `ART-L008-Q019` (Art & Architecture)
- [x] `GEO-L020-Q028` · L20 · Which tree species is the tallest in the world? → **coast redwood** · stays as `SCI-L019-Q009` (Science)
- [x] `GEO-L021-Q008` · L21 · Which southern supercontinent once joined Africa, South America, Australia and Antarctica? → **Gondwana** · stays as `SCI-L031-Q021` (Science)
- [x] `GEO-L022-Q019` · L22 · Which ruined capital of the Vijayanagara Empire lies in Karnataka? → **Hampi** · stays as `ART-L016-Q019` (Art & Architecture)
- [x] `GEO-L023-Q006` · L23 · What is a ridge of rock debris deposited by a glacier called? → **moraine** · stays as `SCI-L030-Q020` (Science)
- [x] `GEO-L023-Q017` · L23 · Which plain in Myanmar is dotted with thousands of ancient Buddhist temples? → **Bagan** · stays as `ART-L025-Q006` (Art & Architecture)
- [x] `GEO-L023-Q019` · L23 · Which Maharashtra caves are famous for their ancient Buddhist murals? → **Ajanta Caves** · stays as `ART-L004-Q018` (Art & Architecture)
- [x] `GEO-L024-Q019` · L24 · Which Tennessee city is home to the Grand Ole Opry? → **Nashville** · stays as `MUS-L007-Q008` (Music)
- [x] `GEO-L024-Q029` · L24 · What is the deflection of winds caused by Earth's rotation called? → **Coriolis effect** · stays as `SCI-L025-Q021` (Science)
- [x] `GEO-L026-Q016` · L26 · In which Austrian city was Mozart born? → **Salzburg** · stays as `MUS-L012-Q002` (Music)
- [x] `GEO-L026-Q017` · L26 · Which Japanese castle is nicknamed the White Heron? → **Himeji Castle** · stays as `ART-L014-Q009` (Art & Architecture)
- [x] `GEO-L027-Q030` · L27 · What is the calm belt near the Equator where sailing ships were often becalmed? → **doldrums** · stays as `SCI-L028-Q022` (Science)
- [x] `GEO-L028-Q024` · L28 · Which boundary line divided India and Pakistan in 1947? → **Radcliffe Line** · stays as `HIS-L014-Q013` (History)
- [x] `GEO-L030-Q017` · L30 · Which Siamese capital was sacked by the Burmese in 1767? → **Ayutthaya** · stays as `HIS-L020-Q012` (History)
- [x] `GEO-L030-Q019` · L30 · Which Indian city's master plan was drawn up by Le Corbusier? → **Chandigarh** · stays as `ART-L010-Q005` (Art & Architecture)
- [x] `GEO-L031-Q018` · L31 · Which vast adobe city near Trujillo was the capital of the Chimú? → **Chan Chan** · stays as `ART-L029-Q002` (Art & Architecture)
- [x] `GEO-L031-Q026` · L31 · Which Malian people are known for cliff villages along the Bandiagara Escarpment? → **Dogon** · stays as `ART-L035-Q003` (Art & Architecture)
- [x] `GEO-L034-Q006` · L34 · What is a fast-moving avalanche of hot gas and volcanic debris called? → **pyroclastic flow** · stays as `SCI-L035-Q023` (Science)
- [x] `GEO-L034-Q018` · L34 · Which Colorado national park preserves Ancestral Puebloan cliff dwellings? → **Mesa Verde** · stays as `ART-L025-Q013` (Art & Architecture)
- [x] `GEO-L034-Q019` · L34 · Which island caves in Mumbai harbour hold huge Shiva sculptures? → **Elephanta Caves** · stays as `ART-L013-Q018` (Art & Architecture)
- [x] `GEO-L035-Q017` · L35 · By what name is Bhutan's cliffside Paro Taktsang monastery known? → **Tiger's Nest** · stays as `ART-L020-Q013` (Art & Architecture)
- [x] `GEO-L035-Q018` · L35 · Which Maya city in Chiapas has the Temple of the Inscriptions? → **Palenque** · stays as `ART-L029-Q006` (Art & Architecture)
- [x] `GEO-L035-Q020` · L35 · Which Ethiopian city is famous for its giant carved stelae? → **Aksum** · stays as `ART-L024-Q017` (Art & Architecture)
- [x] `GEO-L036-Q028` · L36 · What is a cold, dense wind that flows downhill off an ice sheet called? → **katabatic wind** · stays as `SCI-L042-Q020` (Science)
- [x] `GEO-L038-Q019` · L38 · Which Madhya Pradesh rock shelters contain prehistoric paintings? → **Bhimbetka** · stays as `ART-L018-Q021` (Art & Architecture)
- [x] `GEO-L038-Q024` · L38 · What is the conventional boundary of space, 100 km above sea level, called? → **Kármán line** · stays as `SCI-L035-Q024` (Science)
- [x] `GEO-L039-Q006` · L39 · What is a destructive volcanic mudflow called? → **lahar** · stays as `SCI-L035-Q022` (Science)
- [x] `GEO-L039-Q016` · L39 · Which Yemeni town of mud-brick tower houses is called the Manhattan of the Desert? → **Shibam** · stays as `ART-L033-Q015` (Art & Architecture)
- [x] `GEO-L041-Q017` · L41 · Which great Mississippian mound city lies near modern St. Louis? → **Cahokia** · stays as `HIS-L026-Q018` (History)
- [x] `GEO-L041-Q030` · L41 · What is the towering, wall-like dust storm often pushed ahead of thunderstorms in Sudan called? → **haboob** · stays as `SCI-L034-Q022` (Science)
- [x] `GEO-L043-Q017` · L43 · Which New Mexico canyon holds Ancestral Puebloan great houses such as Pueblo Bonito? → **Chaco Canyon** · stays as `ART-L035-Q019` (Art & Architecture)
- [x] `GEO-L045-Q006` · L45 · What is the boundary between Earth's crust and mantle called? → **Mohorovičić discontinuity** · stays as `SCI-L036-Q020` (Science)
- [x] `GEO-L046-Q016` · L46 · Where is the tomb of Cyrus the Great? → **Pasargadae** · stays as `HIS-L042-Q026` (History)
- [x] `GEO-L047-Q018` · L47 · Which South African hilltop kingdom site is famed for a small golden rhinoceros? → **Mapungubwe** · stays as `ART-L043-Q023` (Art & Architecture)
- [x] `GEO-L047-Q019` · L47 · Which Rajasthan Jain temple is famed for its 1,444 carved marble pillars? → **Ranakpur** · stays as `ART-L028-Q019` (Art & Architecture)
- [x] `GEO-L048-Q017` · L48 · Which Andean temple centre gave its name to an early Peruvian culture known for the Lanzón stela? → **Chavín de Huántar** · stays as `ART-L044-Q009` (Art & Architecture)
- [x] `GEO-L048-Q019` · L48 · Where in Gujarat does an 11th-century Sun Temple stand above a great stepped tank? → **Modhera** · stays as `ART-L031-Q019` (Art & Architecture)

### Art & Architecture (43)

- [x] `ART-L001-Q002` · L1 · In which city is the Eiffel Tower? → **Paris** · stays as `GEO-L002-Q016` (Geography)
- [x] `ART-L001-Q005` · L1 · In which city does the Statue of Liberty stand? → **New York City** · stays as `GEO-L001-Q016` (Geography)
- [x] `ART-L001-Q010` · L1 · In which Indian city is the Taj Mahal? → **Agra** · stays as `GEO-L004-Q017` (Geography)
- [x] `ART-L001-Q013` · L1 · In which country is the Great Wall? → **China** · stays as `GEO-L001-Q014` (Geography)
- [x] `ART-L001-Q014` · L1 · Which city does the Christ the Redeemer statue look over? → **Rio de Janeiro** · stays as `GEO-L003-Q016` (Geography)
- [x] `ART-L001-Q016` · L1 · Which city is home to the Colosseum? → **Rome** · stays as `GEO-L001-Q019` (Geography)
- [x] `ART-L001-Q020` · L1 · In which country are the Pyramids of Giza? → **Egypt** · stays as `GEO-L001-Q013` (Geography)
- [x] `ART-L001-Q024` · L1 · In which city does the Burj Khalifa stand? → **Dubai** · stays as `GEO-L002-Q018` (Geography)
- [x] `ART-L002-Q002` · L2 · Which city's skyline features the clock tower known as Big Ben? → **London** · stays as `GEO-L001-Q017` (Geography)
- [x] `ART-L002-Q007` · L2 · In which country is Machu Picchu? → **Peru** · stays as `GEO-L004-Q014` (Geography)
- [x] `ART-L002-Q010` · L2 · The Parthenon crowns a hill in which city? → **Athens** · stays as `GEO-L003-Q017` (Geography)
- [x] `ART-L002-Q019` · L2 · The Golden Gate Bridge spans the entrance to which city's bay? → **San Francisco** · stays as `GEO-L002-Q019` (Geography)
- [x] `ART-L003-Q005` · L3 · In which country is the ancient rock-cut city of Petra? → **Jordan** · stays as `GEO-L006-Q012` (Geography)
- [x] `ART-L003-Q013` · L3 · In which city is the small bronze statue Manneken Pis? → **Brussels** · stays as `GEO-L018-Q016` (Geography)
- [x] `ART-L003-Q015` · L3 · In which Indian city is the Sikhs' Golden Temple? → **Amritsar** · stays as `GEO-L006-Q017` (Geography)
- [x] `ART-L003-Q022` · L3 · Which city is home to the Hagia Sophia? → **Istanbul** · stays as `GEO-L007-Q016` (Geography)
- [x] `ART-L003-Q024` · L3 · In which city does the Little Mermaid statue sit on a rock by the harbour? → **Copenhagen** · stays as `GEO-L012-Q016` (Geography)
- [x] `ART-L003-Q027` · L3 · In which country is the temple complex of Angkor Wat? → **Cambodia** · stays as `GEO-L007-Q013` (Geography)
- [x] `ART-L004-Q002` · L4 · The CN Tower rises over which Canadian city? → **Toronto** · stays as `GEO-L006-Q016` (Geography)
- [x] `ART-L004-Q006` · L4 · In which city are the Petronas Twin Towers? → **Kuala Lumpur** · stays as `GEO-L007-Q017` (Geography)
- [x] `ART-L005-Q008` · L5 · Which copper and tin alloy is widely used to cast statues? → **Bronze** · stays as `SCI-L013-Q014` (Science)
- [x] `ART-L005-Q018` · L5 · In which Spanish city is the Alhambra? → **Granada** · stays as `GEO-L017-Q016` (Geography)
- [x] `ART-L005-Q028` · L5 · In which city is the Hawa Mahal, the "Palace of Winds"? → **Jaipur** · stays as `GEO-L007-Q019` (Geography)
- [x] `ART-L006-Q005` · L6 · Which city is home to the Sagrada Família basilica? → **Barcelona** · stays as `GEO-L004-Q016` (Geography)
- [x] `ART-L007-Q009` · L7 · From which Delhi fort does India's prime minister raise the flag on Independence Day? → **Red Fort** · stays as `HIS-L003-Q016` (History)
- [x] `ART-L007-Q022` · L7 · Which Indian city is famous for the Charminar? → **Hyderabad** · stays as `GEO-L009-Q019` (Geography)
- [x] `ART-L008-Q022` · L8 · In which city does the white marble Victoria Memorial stand? → **Kolkata** · stays as `GEO-L008-Q020` (Geography)
- [x] `ART-L009-Q018` · L9 · In which city is the Potala Palace? → **Lhasa** · stays as `GEO-L015-Q016` (Geography)
- [x] `ART-L010-Q008` · L10 · Near which Chinese city was the Terracotta Army discovered? → **Xi'an** · stays as `GEO-L012-Q017` (Geography)
- [x] `ART-L010-Q019` · L10 · On the bank of which river does the Taj Mahal stand? → **Yamuna** · stays as `GEO-L030-Q008` (Geography)
- [x] `ART-L011-Q013` · L11 · What metal forms the Statue of Liberty's skin, which turned green over time? → **Copper** · stays as `SCI-L016-Q012` (Science)
- [x] `ART-L014-Q012` · L14 · In which city is the Meenakshi Amman Temple? → **Madurai** · stays as `GEO-L019-Q020` (Geography)
- [x] `ART-L017-Q003` · L17 · In which Japanese city is the Great Buddha of Tōdai-ji? → **Nara** · stays as `GEO-L022-Q017` (Geography)
- [x] `ART-L019-Q013` · L19 · Near which oasis town in western China are the Mogao Caves? → **Dunhuang** · stays as `GEO-L038-Q016` (Geography)
- [x] `ART-L019-Q019` · L19 · Which Roman wall runs across northern England? → **Hadrian's Wall** · stays as `HIS-L003-Q002` (History)
- [x] `ART-L019-Q023` · L19 · In which city is the Charles Bridge? → **Prague** · stays as `GEO-L008-Q016` (Geography)
- [x] `ART-L020-Q009` · L20 · In which town is the Mahabodhi Temple, where the Buddha attained enlightenment? → **Bodh Gaya** · stays as `GEO-L017-Q020` (Geography)
- [x] `ART-L020-Q023` · L20 · Which city's Ponte Vecchio is lined with shops? → **Florence** · stays as `GEO-L009-Q015` (Geography)
- [x] `ART-L021-Q016` · L21 · In which city is the Registan, a square framed by three madrasas? → **Samarkand** · stays as `GEO-L025-Q017` (Geography)
- [x] `ART-L022-Q015` · L22 · In which Iranian city is Naqsh-e Jahan Square? → **Isfahan** · stays as `GEO-L032-Q017` (Geography)
- [x] `ART-L032-Q005` · L32 · Which Ming emperor built the Forbidden City? → **Yongle Emperor** · stays as `HIS-L017-Q010` (History)
- [x] `ART-L033-Q012` · L33 · In which Indian city is the Bara Imambara with its maze, the Bhool Bhulaiya? → **Lucknow** · stays as `GEO-L035-Q019` (Geography)
- [x] `ART-L034-Q029` · L34 · Which designer created title sequences for Hitchcock films such as Vertigo? → **Saul Bass** · stays as `MTV-L040-Q018` (Movies & TV)

### Movies & TV (40)

- [x] `MTV-L002-Q003` · L2 · Which little dog travels to Oz with Dorothy in The Wizard of Oz (1939)? → **Toto** · stays as `LIT-L005-Q013` (Literature)
- [x] `MTV-L002-Q009` · L2 · Which school of witchcraft and wizardry does Harry Potter attend? → **Hogwarts** · stays as `LIT-L001-Q001` (Literature)
- [x] `MTV-L002-Q015` · L2 · Which Lord of the Rings creature calls the Ring "my precious"? → **Gollum** · stays as `LIT-L003-Q012` (Literature)
- [x] `MTV-L002-Q017` · L2 · Who sang "My Heart Will Go On" from Titanic (1997)? → **Celine Dion** · stays as `MUS-L001-Q016` (Music)
- [x] `MTV-L005-Q003` · L5 · Which cannibal psychiatrist appears in The Silence of the Lambs (1991)? → **Hannibal Lecter** · stays as `LIT-L007-Q008` (Literature)
- [x] `MTV-L006-Q005` · L6 · Which heroine volunteers as tribute in place of her little sister Prim? → **Katniss Everdeen** · stays as `LIT-L003-Q005` (Literature)
- [x] `MTV-L006-Q009` · L6 · What does Cinderella leave behind as she flees the royal ball? → **A glass slipper** · stays as `LIT-L001-Q009` (Literature)
- [x] `MTV-L006-Q019` · L6 · At which London address do Sherlock and John share a flat in Sherlock? → **221B Baker Street** · stays as `LIT-L004-Q010` (Literature)
- [x] `MTV-L008-Q008` · L8 · Which wizarding sport is played on broomsticks? → **Quidditch** · stays as `LIT-L007-Q001` (Literature)
- [x] `MTV-L008-Q014` · L8 · Who composed the scores for Star Wars, Jaws and Superman (1978)? → **John Williams** · stays as `MUS-L006-Q003` (Music)
- [x] `MTV-L009-Q014` · L9 · Which song is danced on top of a moving train in Dil Se.. (1998)? → **"Chaiyya Chaiyya"** · stays as `MUS-L009-Q003` (Music)
- [x] `MTV-L010-Q029` · L10 · Which Kate Bush song returned to the charts thanks to Stranger Things? → **"Running Up That Hill"** · stays as `MUS-L030-Q001` (Music)
- [x] `MTV-L011-Q016` · L11 · Who sang "I Will Always Love You" in The Bodyguard (1992)? → **Whitney Houston** · stays as `MUS-L002-Q021` (Music)
- [x] `MTV-L012-Q018` · L12 · Which composer won two Oscars for Slumdog Millionaire? → **A. R. Rahman** · stays as `MUS-L006-Q023` (Music)
- [x] `MTV-L013-Q009` · L13 · Which Hogwarts house is Harry sorted into? → **Gryffindor** · stays as `LIT-L011-Q001` (Literature)
- [x] `MTV-L014-Q010` · L14 · Which snowy owl delivers Harry Potter's post? → **Hedwig** · stays as `LIT-L005-Q005` (Literature)
- [x] `MTV-L015-Q007` · L15 · In which Washington town is Twilight set? → **Forks** · stays as `LIT-L016-Q030` (Literature)
- [x] `MTV-L016-Q015` · L16 · Which Welsh singer recorded the Bond theme "Goldfinger"? → **Shirley Bassey** · stays as `MUS-L023-Q009` (Music)
- [x] `MTV-L017-Q029` · L17 · Who composed The Simpsons theme? → **Danny Elfman** · stays as `MUS-L020-Q019` (Music)
- [x] `MTV-L019-Q028` · L19 · Who composed the Game of Thrones theme? → **Ramin Djawadi** · stays as `MUS-L025-Q013` (Music)
- [x] `MTV-L020-Q015` · L20 · Which composer is hailed as "Isaignani", the Maestro of Tamil film music? → **Ilaiyaraaja** · stays as `MUS-L018-Q026` (Music)
- [x] `MTV-L020-Q029` · L20 · Who composed the Mission: Impossible theme for the 1960s TV series? → **Lalo Schifrin** · stays as `MUS-L029-Q009` (Music)
- [x] `MTV-L023-Q015` · L23 · Who composed the score for Titanic (1997)? → **James Horner** · stays as `MUS-L020-Q003` (Music)
- [x] `MTV-L023-Q016` · L23 · Which singer gave Rajesh Khanna his voice for "Mere Sapno Ki Rani" in Aradhana (1969)? → **Kishore Kumar** · stays as `MUS-L005-Q026` (Music)
- [x] `MTV-L025-Q016` · L25 · Which Oscar-winning song plays over the bicycle scene in Butch Cassidy and the Sundance Kid? → **"Raindrops Keep Fallin' on My Head"** · stays as `MUS-L031-Q003` (Music)
- [x] `MTV-L027-Q015` · L27 · Who composed the score for The Godfather? → **Nino Rota** · stays as `MUS-L022-Q009` (Music)
- [x] `MTV-L027-Q016` · L27 · Which singer-songwriter wrote and sang "You've Got a Friend in Me"? → **Randy Newman** · stays as `MUS-L017-Q009` (Music)
- [x] `MTV-L032-Q015` · L32 · Who composed the scores for The Lord of the Rings films? → **Howard Shore** · stays as `MUS-L017-Q029` (Music)
- [x] `MTV-L035-Q015` · L35 · Who composed the songs of Guide (1965)? → **S. D. Burman** · stays as `MUS-L022-Q024` (Music)
- [x] `MTV-L036-Q014` · L36 · Which piece of classical music plays during the helicopter attack in Apocalypse Now? → **"Ride of the Valkyries"** · stays as `MUS-L010-Q011` (Music)
- [x] `MTV-L037-Q015` · L37 · Who composed the Amélie soundtrack? → **Yann Tiersen** · stays as `MUS-L030-Q009` (Music)
- [x] `MTV-L038-Q014` · L38 · Who is the credited composer of the James Bond Theme? → **Monty Norman** · stays as `MUS-L042-Q009` (Music)
- [x] `MTV-L038-Q027` · L38 · Which BBC Radiophonic Workshop musician realised the Doctor Who theme? → **Delia Derbyshire** · stays as `MUS-L037-Q009` (Music)
- [x] `MTV-L039-Q016` · L39 · Which Japanese composer shared the Oscar for The Last Emperor (1987)? → **Ryuichi Sakamoto** · stays as `MUS-L033-Q009` (Music)
- [x] `MTV-L040-Q013` · L40 · Who composed the scores for King Kong (1933) and Gone with the Wind? → **Max Steiner** · stays as `MUS-L034-Q009` (Music)
- [x] `MTV-L040-Q030` · L40 · In which year did MTV launch? → **1981** · stays as `MUS-L021-Q030` (Music)
- [x] `MTV-L044-Q029` · L44 · Who composed the Malgudi Days theme? → **L. Vaidyanathan** · stays as `MUS-L049-Q024` (Music)
- [x] `MTV-L045-Q015` · L45 · Who was the first woman to win the Oscar for original score, for Emma (1996)? → **Rachel Portman** · stays as `MUS-L039-Q003` (Music)
- [x] `MTV-L048-Q003` · L48 · Which singer-actor played the title role in the Hindi Devdas (1935)? → **K. L. Saigal** · stays as `MUS-L031-Q026` (Music)
- [x] `MTV-L048-Q012` · L48 · Who composed the music for Rashomon and Seven Samurai? → **Fumio Hayasaka** · stays as `MUS-L045-Q009` (Music)

### Science (25)

- [x] `SCI-L002-Q022` · L2 · Which is the highest mountain above sea level? → **Mount Everest** · stays as `GEO-L001-Q008` (Geography)
- [x] `SCI-L002-Q024` · L2 · Who was the first person to walk on the Moon? → **Neil Armstrong** · stays as `HIS-L001-Q030` (History)
- [x] `SCI-L003-Q022` · L3 · Which is the largest hot desert in the world? → **Sahara** · stays as `GEO-L002-Q008` (Geography)
- [x] `SCI-L005-Q020` · L5 · What is the imaginary line around the middle of the Earth called? → **Equator** · stays as `GEO-L001-Q023` (Geography)
- [x] `SCI-L007-Q023` · L7 · Which seasonal wind brings heavy summer rain to India and South Asia? → **Monsoon** · stays as `GEO-L002-Q028` (Geography)
- [x] `SCI-L008-Q021` · L8 · Which volcano buried the Roman town of Pompeii in AD 79? → **Mount Vesuvius** · stays as `GEO-L004-Q001` (Geography)
- [x] `SCI-L009-Q022` · L9 · Which salt lake is so salty that swimmers float on it with ease? → **Dead Sea** · stays as `GEO-L003-Q002` (Geography)
- [x] `SCI-L011-Q024` · L11 · Who became the first person to travel into space, in 1961? → **Yuri Gagarin** · stays as `HIS-L005-Q029` (History)
- [x] `SCI-L012-Q022` · L12 · What is the deepest part of the world's oceans? → **Mariana Trench** · stays as `GEO-L005-Q010` (Geography)
- [x] `SCI-L014-Q021` · L14 · What is the horseshoe-shaped belt of volcanoes and earthquakes around the Pacific called? → **Ring of Fire** · stays as `GEO-L007-Q001` (Geography)
- [x] `SCI-L016-Q026` · L16 · Which Pacific islands, with their finches and giant tortoises, inspired Charles Darwin? → **Galápagos Islands** · stays as `GEO-L005-Q003` (Geography)
- [x] `SCI-L019-Q022` · L19 · Which warm Atlantic current helps keep north-west Europe mild? → **Gulf Stream** · stays as `GEO-L016-Q029` (Geography)
- [x] `SCI-L020-Q020` · L20 · Which Indonesian volcano's 1883 eruption was heard thousands of kilometres away? → **Krakatoa** · stays as `GEO-L015-Q002` (Geography)
- [x] `SCI-L028-Q008` · L28 · Which Indian forest is the last wild refuge of the Asiatic lion? → **Gir Forest** · stays as `GEO-L017-Q029` (Geography)
- [x] `SCI-L028-Q020` · L28 · Which underwater mountain range marks where the Atlantic sea floor is spreading apart? → **Mid-Atlantic Ridge** · stays as `GEO-L021-Q006` (Geography)
- [x] `SCI-L028-Q021` · L28 · Measured from base to peak, which Hawaiian mountain is the tallest on Earth? → **Mauna Kea** · stays as `GEO-L021-Q009` (Geography)
- [x] `SCI-L030-Q022` · L30 · What is the highest mountain in the Americas? → **Aconcagua** · stays as `GEO-L014-Q008` (Geography)
- [x] `SCI-L032-Q022` · L32 · What is the hot, dusty wind that blows from the Sahara into southern Europe called? → **Sirocco** · stays as `GEO-L028-Q028` (Geography)
- [x] `SCI-L033-Q023` · L33 · What is the cold northerly wind that funnels down France's Rhône valley called? → **Mistral** · stays as `GEO-L026-Q029` (Geography)
- [x] `SCI-L037-Q021` · L37 · Which warm, dry wind east of the Rocky Mountains is nicknamed the 'snow eater'? → **Chinook** · stays as `GEO-L030-Q028` (Geography)
- [x] `SCI-L040-Q021` · L40 · Which is the southernmost active volcano on Earth, known for its long-lived lava lake? → **Mount Erebus** · stays as `GEO-L044-Q005` (Geography)
- [x] `SCI-L042-Q022` · L42 · Which scorching Ethiopian lowland contains the colourful hot springs of Dallol? → **Danakil Depression** · stays as `GEO-L032-Q003` (Geography)
- [x] `SCI-L043-Q022` · L43 · Which Siberian lake is the deepest in the world? → **Lake Baikal** · stays as `GEO-L008-Q009` (Geography)
- [x] `SCI-L045-Q030` · L45 · Which early electronic instrument is played without being touched, by moving the hands near two antennas? → **Theremin** · stays as `MUS-L023-Q006` (Music)
- [x] `SCI-L049-Q023` · L49 · Which Andean peak on the Chile–Argentina border is the highest volcano on Earth? → **Ojos del Salado** · stays as `GEO-L036-Q009` (Geography)

### History (18)

- [x] `HIS-L002-Q006` · L2 · Which Renaissance artist painted the ceiling of the Sistine Chapel? → **Michelangelo** · stays as `ART-L001-Q003` (Art & Architecture)
- [x] `HIS-L002-Q012` · L2 · What is the name of the vast imperial palace complex in the heart of Beijing? → **Forbidden City** · stays as `GEO-L010-Q017` (Geography)
- [x] `HIS-L002-Q024` · L2 · Which great river flows north through Egypt and made ancient civilisation there possible? → **Nile** · stays as `GEO-L001-Q001` (Geography)
- [x] `HIS-L007-Q002` · L7 · Which ancient Greek physician is called the 'father of medicine'? → **Hippocrates** · stays as `SCI-L012-Q026` (Science)
- [x] `HIS-L007-Q018` · L7 · Which ancient Chinese sage is traditionally credited with writing the Tao Te Ching? → **Laozi** · stays as `LIT-L026-Q029` (Literature)
- [x] `HIS-L008-Q013` · L8 · Who became the first non-European to win the Nobel Prize in Literature, in 1913? → **Rabindranath Tagore** · stays as `LIT-L016-Q015` (Literature)
- [x] `HIS-L009-Q004` · L9 · Which Polish astronomer proposed in 1543 that the Earth and planets orbit the Sun? → **Nicolaus Copernicus** · stays as `SCI-L013-Q029` (Science)
- [x] `HIS-L009-Q025` · L9 · Which Ethiopian town is famed for its churches carved from solid rock? → **Lalibela** · stays as `GEO-L025-Q020` (Geography)
- [x] `HIS-L010-Q010` · L10 · Which ancient Chinese strategist is traditionally credited with writing The Art of War? → **Sun Tzu** · stays as `LIT-L013-Q026` (Literature)
- [x] `HIS-L010-Q030` · L10 · Which Frenchman founded the International Olympic Committee and revived the modern Olympic Games in 1896? → **Pierre de Coubertin** · stays as `SPT-L010-Q010` (Sports)
- [x] `HIS-L011-Q030` · L11 · Which British computer scientist invented the World Wide Web at CERN in 1989? → **Tim Berners-Lee** · stays as `SCI-L015-Q028` (Science)
- [x] `HIS-L014-Q023` · L14 · Which queen, wife of Akhenaten, is famous for her painted limestone bust now in Berlin? → **Nefertiti** · stays as `ART-L007-Q008` (Art & Architecture)
- [x] `HIS-L019-Q027` · L19 · Which American sprinter won four gold medals at the 1936 Berlin Olympics? → **Jesse Owens** · stays as `SPT-L006-Q011` (Sports)
- [x] `HIS-L020-Q017` · L20 · Which rock-cut Buddhist cave complex in Maharashtra is famed for its ancient wall paintings? → **Ajanta Caves** · stays as `ART-L004-Q018` (Art & Architecture)
- [x] `HIS-L021-Q026` · L21 · Which legendary king of Uruk is the hero of an ancient Mesopotamian epic? → **Gilgamesh** · stays as `LIT-L019-Q028` (Literature)
- [x] `HIS-L042-Q015` · L42 · Which 12th-century poet-reformer, a minister to a Kalachuri king, founded the Lingayat tradition in Karnataka? → **Basavanna** · stays as `LIT-L041-Q022` (Literature)
- [x] `HIS-L047-Q011` · L47 · Which Han polymath invented the first seismoscope in 132 CE and improved the armillary sphere? → **Zhang Heng** · stays as `SCI-L050-Q028` (Science)
- [x] `HIS-L048-Q012` · L48 · Which Song polymath wrote the Dream Pool Essays, describing the magnetic compass and movable type? → **Shen Kuo** · stays as `SCI-L050-Q027` (Science)

### Music (12)

- [x] `MUS-L001-Q019` · L1 · Which musical tells the story of the von Trapp family singers? → **The Sound of Music** · stays as `MTV-L006-Q016` (Movies & TV)
- [x] `MUS-L003-Q002` · L3 · In which city is the famous opera house with sail-shaped roofs? → **Sydney** · stays as `GEO-L001-Q018` (Geography)
- [x] `MUS-L005-Q003` · L5 · Which 1987 film features '(I've Had) The Time of My Life'? → **Dirty Dancing** · stays as `MTV-L010-Q012` (Movies & TV)
- [x] `MUS-L005-Q030` · L5 · Which 1984 film's theme song asks who you're gonna call? → **Ghostbusters** · stays as `MTV-L002-Q016` (Movies & TV)
- [x] `MUS-L007-Q022` · L7 · Which actor won an Oscar for playing Freddie Mercury in Bohemian Rhapsody (2018)? → **Rami Malek** · stays as `MTV-L028-Q018` (Movies & TV)
- [x] `MUS-L007-Q028` · L7 · Who wrote 'Jana Gana Mana', India's national anthem? → **Rabindranath Tagore** · stays as `LIT-L003-Q030` (Literature)
- [x] `MUS-L013-Q030` · L13 · Which singer-songwriter won the 2016 Nobel Prize in Literature? → **Bob Dylan** · stays as `LIT-L011-Q029` (Literature)
- [x] `MUS-L015-Q003` · L15 · Which composer scored The Lion King (1994) and Gladiator? → **Hans Zimmer** · stays as `MTV-L014-Q016` (Movies & TV); `MTV-L029-Q015` (Movies & TV)
- [x] `MUS-L016-Q021` · L16 · Which sitcom's theme is 'I'll Be There for You' by the Rembrandts? → **Friends** · stays as `MTV-L003-Q019` (Movies & TV)
- [x] `MUS-L029-Q018` · L29 · Which Ibsen play did Grieg write incidental music for? → **Peer Gynt** · stays as `LIT-L028-Q025` (Literature)
- [x] `MUS-L034-Q006` · L34 · Who invented the phonograph in 1877? → **Thomas Edison** · stays as `SCI-L017-Q027` (Science)
- [x] `MUS-L034-Q021` · L34 · Which sitcom's theme is 'Where Everybody Knows Your Name'? → **Cheers** · stays as `MTV-L016-Q030` (Movies & TV)

### Literature (2)

- [x] `LIT-L010-Q030` · L10 · Which Andrew Lloyd Webber musical, with the song "Memory", is based on comic poems by T.S. Eliot? → **Cats** · stays as `MUS-L005-Q011` (Music)
- [x] `LIT-L011-Q023` · L11 · Which Banjo Paterson song about a swagman is often called Australia's unofficial anthem? → **Waltzing Matilda** · stays as `MUS-L010-Q008` (Music)

## Checked, not duplicates (no action)

Same answer, different fact. Both copies stay.

- `ART-L002-Q013` In which city is St Basil's Cathedral, beside Red Square? → Moscow  /  `GEO-L002-Q020` In which city are the Kremlin and Red Square? → Moscow
- `GEO-L019-Q017` Which ancient Mesopotamian city had the blue-tiled Ishtar Gate? → Babylon  /  `HIS-L002-Q025` Which ancient Mesopotamian city was famous for its Hanging Gardens? → Babylon
- `ART-L041-Q013` Which Aztec earth goddess is shown in a massive statue with a skirt of snakes? → Coatlicue  /  `LIT-L040-Q027` Which Aztec earth goddess is the mother of Huitzilopochtli? → Coatlicue

## What the scan can miss

`cross_check.py` pairs questions across categories that have the same correct answer and share at least 30% of their key words, plus any with identical wording. It misses the same fact asked the other way round ("Who painted X?" against "What did Y paint?") and answers written differently ("Leonardo" against "Leonardo da Vinci"). For example, it found Ajanta Caves in Art & Architecture against both History and Geography, but not History against Geography, because those two are worded too differently. That pair is covered here because both of those copies are on the list. Expect a few more to turn up while writing replacements.
