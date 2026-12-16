# Question bank generation brief

You are writing one category of a multiple-choice trivia bank for a mobile quiz game: **1,500 original questions, 50 levels × 30 questions**, getting steadily harder from Level 1 to Level 50. The category is named in the message that pointed you to this file.

Re-read this file before starting each tier, and whenever your context has been summarized. This file and the work folder hold everything you need to resume.

## 0. Settings

**Audience:** English-speaking adults worldwide. Up to about 15% of questions may be India-specific; the rest should be known internationally.

| Category | `category` value | ID prefix | File name |
|---|---|---|---|
| Science | `Science` | `SCI` | `science` |
| History | `History` | `HIS` | `history` |
| Sports | `Sports` | `SPT` | `sports` |
| Movies & TV | `Movies & TV` | `MTV` | `movies_tv` |
| Geography | `Geography` | `GEO` | `geography` |
| Literature | `Literature` | `LIT` | `literature` |
| Music | `Music` | `MUS` | `music` |
| Food & Drink | `Food & Drink` | `FOD` | `food_drink` |
| Art & Architecture | `Art & Architecture` | `ART` | `art` |

Paths, from the repo root (`<file>` is the file name above):

- Work folder: `docs/Question Bank/v2/<file>_work/`
- Plan files: `plan_t01.tsv` … `plan_t10.tsv` in the work folder
- Question files: `q_t01.jsonl` … `q_t10.jsonl` in the work folder
- Final file: `docs/Question Bank/v2/<file>.jsonl`
- Validator: `docs/Question Bank/validate_bank.py` (already written; run it, never edit it)

Don't change the old files in `docs/Question Bank/`.

## 1. Output format

One JSON object per line, these fields in this order:

```json
{"id": "SCI-L001-Q001", "category": "Science", "level": 1, "difficulty": "Novice", "question": "Which planet is known as the Red Planet?", "options": [{"id": "A", "text": "Venus"}, {"id": "B", "text": "Mars"}, {"id": "C", "text": "Jupiter"}, {"id": "D", "text": "Mercury"}], "correct_option": "B", "points": 100}
```

- `id`: `<PREFIX>-L<level, 3 digits>-Q<number within the level, 001–030>`
- `difficulty`: the tier name from section 3; `points` = level × 100
- `options`: always 4, ids A–D in that order
- UTF-8, characters such as é written directly, no blank lines

## 2. Rules for every question

**Write every question yourself.** Don't write a script, template or loop that produces or rewords questions. Scripts are only for running the validator, joining files, and (optionally) reordering options to balance answer letters without changing any text.

### Accuracy comes first

1. Only use facts you are certain of. If you hesitate over a fact, use a different one.
2. Exactly one option is correct. Check that no wrong option is also defensible: co-discoverers and co-founders, another name or spelling of the answer, where something is stored versus where it's made, a rule that has changed.
3. Check every number, date and year that appears in the question itself, not only the answer. If a year in the question isn't needed, leave it out.
4. The answer must be the kind of thing the question asks for. If it asks for a tournament, the answer is a tournament, not the sport.
5. Only stable facts: dated past events, historic firsts, finished careers. Nothing "current", no "most ever" for anyone still competing, and nothing from the final 12 months before your knowledge cutoff.
6. Disambiguate. Add the year to any title that has been remade or shares its name ("The Lion King (1994)"). Name the country for TV formats with several versions ("The Office (US)"). For TV, "created by" means the credited creator, not the director.

### No repeats

7. Each fact appears once in the whole category. That includes reversed forms (symbol → element and element → symbol), rewordings, and the same fact at a different level.
8. A correct answer may appear at most 3 times in the category, and only for clearly different facts.

### Fair to the player

9. The answer, or a telling part of it, must not appear in the question. No "X or Y?" questions.
10. Wrong options are real things of the same kind as the answer: real films, real scientists, real treaties. Numbers are close to the answer. Keep options similar in length and form, so the correct one isn't the longest option more than about a third of the time. No "all of the above" or "none of the above". "NOT" questions: at most 2% of the category.
11. In each level, each letter A–D is correct 7 or 8 times, with no visible pattern.

### Readable on a phone

12. Natural, varied phrasing: one clear question ending in a single "?". Don't start many questions the same way, and never use fixed prefixes such as "Identify the correct answer:".
13. Questions under 200 characters (ideally under 120). Options under 60 characters (ideally under 30).
14. Consistent spelling throughout; pick British or American English and stick to it.

## 3. Difficulty

Difficulty comes from **what is asked**, meaning how few people know it, never from confusing wording. Wrong options also get closer to the answer as levels rise. At Novice they are clearly different; at Legend they are near-misses: same era, same field, years 1–3 apart.

| Tier | Levels | `difficulty` | Share of the audience who would know it |
|---|---|---|---|
| 1 | 1–5 | Novice | ~90%: everyday knowledge |
| 2 | 6–10 | Beginner | ~80% |
| 3 | 11–15 | Apprentice | ~70%: school level, very well-known culture |
| 4 | 16–20 | Intermediate | ~60% |
| 5 | 21–25 | Skilled | ~50%: an interested adult |
| 6 | 26–30 | Advanced | ~40%: a regular quiz player |
| 7 | 31–35 | Expert | ~30%: someone who follows the subject |
| 8 | 36–40 | Master | ~20%: an enthusiast |
| 9 | 41–45 | Grandmaster | ~10%: a dedicated enthusiast |
| 10 | 46–50 | Legend | ~5%: specialist knowledge, but well documented |

Within a tier, the first level is slightly easier than the fifth. Calibration examples, one per tier (don't reuse them):

| Tier | Science | History | Sports | Movies & TV |
|---|---|---|---|---|
| Novice | Red Planet → Mars | First US president → George Washington | Players per side in football → 11 | Cowboy toy in Toy Story → Woody |
| Beginner | Legs on an insect → 6 | Year WWII ended → 1945 | Rings on the Olympic flag → 5 | Jack in Titanic (1997) → Leonardo DiCaprio |
| Apprentice | Symbol for gold → Au | First Roman emperor → Augustus | Zero in tennis → love | Nation in Black Panther → Wakanda |
| Intermediate | "Powerhouse of the cell" → mitochondrion | Year the French Revolution began → 1789 | First World Cup winner (1930) → Uruguay | Director of Jurassic Park (1993) → Steven Spielberg |
| Skilled | SI unit of resistance → ohm | Treaty ending the Thirty Years' War → Peace of Westphalia | First sub-four-minute mile → Roger Bannister | Walter White's alias → Heisenberg |
| Advanced | Discoverer of the neutron → James Chadwick | Ottoman conqueror of Constantinople → Mehmed II | First perfect 10 in Olympic gymnastics → Nadia Comăneci | First Best Animated Feature Oscar → Shrek |
| Expert | Jupiter's volcanic moon → Io | 1494 Spain–Portugal treaty → Tordesillas | Out first ball in cricket → golden duck | Composer of The Good, the Bad and the Ugly → Ennio Morricone |
| Master | Cepheid period–luminosity relation → Henrietta Leavitt | Justinian's general in North Africa → Belisarius | First Rugby World Cup winner (1987) → New Zealand | Fellini film with the Trevi Fountain scene → La Dolce Vita |
| Grandmaster | Discoverer of Earth's inner core → Inge Lehmann | Aksumite king who adopted Christianity → Ezana | Host city of the 1900 Olympics → Paris | Director of A Separation (2011) → Asghar Farhadi |
| Legend | First artificially produced element → technetium | King of Dahomey who fought the French in the 1890s → Béhanzin | First Davis Cup winner (1900) → United States | Cinematographer of Citizen Kane → Gregg Toland |

| Tier | Geography | Literature | Music | Food & Drink | Art & Architecture |
|---|---|---|---|---|---|
| Novice | Largest ocean → Pacific | Author of the Harry Potter books → J.K. Rowling | Band of John, Paul, George and Ringo → The Beatles | Main ingredient of guacamole → avocado | Painter of the Mona Lisa → Leonardo da Vinci |
| Beginner | Capital of Japan → Tokyo | Author of Romeo and Juliet → William Shakespeare | "King of Pop" → Michael Jackson | Main ingredient of hummus → chickpeas | Painter of The Starry Night → Vincent van Gogh |
| Apprentice | Longest river in South America → Amazon | Author of Pride and Prejudice → Jane Austen | Strings on a standard guitar → 6 | Italian rice dish cooked slowly in stock → risotto | Mausoleum built by Shah Jahan → Taj Mahal |
| Intermediate | Capital of Australia → Canberra | Captain in Moby-Dick → Ahab | Composer of the Moonlight Sonata → Beethoven | Spice from the crocus flower → saffron | Sculptor of David (1504) → Michelangelo |
| Skilled | Strait between Spain and Morocco → Strait of Gibraltar | Author of One Hundred Years of Solitude → Gabriel García Márquez | Composer of The Four Seasons → Antonio Vivaldi | Japanese pufferfish delicacy → fugu | Painter of The Persistence of Memory → Salvador Dalí |
| Advanced | Highest uninterrupted waterfall → Angel Falls | Narrator of The Great Gatsby → Nick Carraway | Opera with the aria "Nessun dorma" → Turandot | Cheese in a classic tiramisu → mascarpone | Architect of the Sagrada Família → Antoni Gaudí |
| Expert | Capital of Burkina Faso → Ouagadougou | Author of Things Fall Apart → Chinua Achebe | Sitar player who taught George Harrison → Ravi Shankar | Peruvian dish of raw fish cured in citrus → ceviche | Painter of Las Meninas → Diego Velázquez |
| Master | Capital of Bhutan → Thimphu | Novel featuring Leopold Bloom → Ulysses | Composer of The Rite of Spring → Igor Stravinsky | Grain used to make injera → teff | Kandinsky and Marc's Munich group → Der Blaue Reiter |
| Grandmaster | Asia's only doubly landlocked country → Uzbekistan | Author of The Tale of Genji → Murasaki Shikibu | Malian guitarist on Talking Timbuktu (1994) → Ali Farka Touré | Mother sauce of roux and white stock → velouté | Painter of The Ambassadors (1533) → Hans Holbein the Younger |
| Legend | Main settlement of Tristan da Cunha → Edinburgh of the Seven Seas | Author of the epic Os Lusíadas → Luís de Camões | Composer of L'Orfeo (1607) → Claudio Monteverdi | Author of the medieval cookbook Le Viandier → Taillevent | Painter of the Isenheim Altarpiece → Matthias Grünewald |

## 4. Coverage for your category

Every level of 30 mixes at least 5 subtopics, with at most 8 questions on one subtopic. The shares below are for the whole category, give or take 5%.

### Science

- Human body and health 15% · Biology (cells, genetics, plants, animals, ecology, evolution) 20% · Chemistry 15% · Physics 15% · Earth science (geology, weather, climate, oceans) 10% · Space and astronomy 10% · Scientists, discoveries and inventions 10% · Everyday science and technology 5%
- Element symbol or atomic-number questions: at most 40 in total, each element at most once.
- Numbers as answers: at most 10%.

### History

- Eras: ancient (to 500 CE) 20% · medieval (500–1500) 15% · early modern (1500–1800) 20% · 1800–1914 20% · 1914 onwards 25%
- Regions: Europe 30% · Asia 30% (India within the audience limit) · Americas 15% · Africa 10% · Middle East 10% · global 5%
- Mix people, events and battles, documents and treaties, places, empires and dynasties, inventions and firsts. Years as answers: at most 15%. "In which present-day country is X?": at most 4%.

### Sports

- No sport over 16%. Rough spread: football (soccer) 15% · cricket 13% · Olympics and athletics 12% · tennis 8% · basketball 7% · motorsport 6% · swimming and cycling 6% · golf 5% · hockey (field and ice) 5% · combat sports 5% · rugby 4% · badminton, table tennis and squash 4% · others (kabaddi, baseball, chess, esports and so on) 10%
- Question types: athletes and famous moments 25% · tournaments, trophies, winners of dated events and firsts 25% · teams, clubs, nicknames and venues 15% · rules and terms at most 25% · numbers (distances, team sizes, scores) at most 10%

### Movies & TV

- Film 60% · TV 40%
- Origin: US 45% · Indian (Hindi and regional, within the audience limit) · British 10% · rest of the world (Korean, Japanese, European, Latin American and others) 15% · animation of any origin 10–15%
- Question types: characters and who played them 25% · plots and settings 20% · famous quotes and catchphrases 10% · directors and creators 15% · awards at specific past ceremonies 10% · music, soundtracks and behind the scenes 10% · release years at most 10%
- Quotes must use the exact, well-known wording.

### Geography

- Physical geography (mountains, rivers, lakes, deserts, islands) 25% · Countries and capitals 20% · Cities and landmarks 15% · Borders, flags and maps 15% · Peoples, languages and currencies 10% · Climate, biomes and natural wonders 10% · Records and superlatives 5%
- Regions: Europe 20% · Asia 25% (India within the audience limit) · Africa 15% · Americas 20% · Oceania and the poles 10% · global 10%
- Nothing that changes: no populations, GDP or rankings by population. Area, length and height records are fine. Capitals, country names and currencies that changed in the last 15 years (Astana, Eswatini, Türkiye, Croatia's euro): avoid, or ask only about the dated change.
- Numbers as answers: at most 10%.

### Literature

- Novels 30% · Characters 20% · Authors and their lives 15% · Poetry 10% · Plays 10% · Myths, epics and ancient texts 10% · Children's and young-adult books 5%
- Origin: English-language 50% · European in translation 20% · Asian (India within the audience limit) 15% · African, Latin American and the rest 15%
- Question types: who wrote it at most 30%. Literary prizes only for a named past year. First lines and quotes use the exact, well-known wording.

### Music

- Pop and rock 30% · Classical and opera 20% · Film and stage music (musicals, film scores, Indian film songs within the audience limit) 15% · Hip hop, R&B, jazz and blues 15% · World and folk music 10% · Instruments and theory 10%
- Question types: artists and bands 30% · songs and albums 25% · composers and songwriters 15% · awards at specific past ceremonies 10% · instruments and terms 10% · release years at most 10%
- Lyrics: a few words at most, exact wording. Chart and sales records only as dated past facts ("first No. 1 of 1964"), never "best-selling ever".

### Food & Drink

- Dishes of the world 30% · Ingredients, herbs and spices 20% · Drinks (tea, coffee, wine, beer, spirits) 15% · Cooking techniques and terms 15% · Food science and nutrition 10% · Chefs, brands and food history 10%
- No single cuisine over 15% (Indian within the audience limit). Avoid dishes whose origin is disputed between countries, and brand facts that can change (recipes, owners, slogans).

### Art & Architecture

- Painting 35% · Architecture and buildings 30% · Sculpture 15% · Movements and techniques 10% · Photography, design and other arts 10%
- Regions: Europe 45% · Asia 20% (India within the audience limit) · Americas 20% · Africa, Middle East and Oceania 15%
- Only undisputed attributions: no workshop pieces, contested works, or buildings with several credited architects unless all are named in the answer. Ask where an artwork is only if it can't move (frescoes, ceilings, buildings).

## 5. Workflow

Work through every phase without stopping to ask questions. Make sensible choices and list them in the final report.

**Resuming:** if the work folder already has files, run the validator on them, fix what it reports, and carry on from the first missing file.

### Phase 1: plan all 1,500 facts

1. Write the plan one tier per file: `plan_t01.tsv` holds levels 1–5, `plan_t02.tsv` levels 6–10, and so on. One line per question, with real tab characters: `level<TAB>subtopic<TAB>answer<TAB>fact in a few words`, for example `1	Space and astronomy	Mars	planet known as the Red Planet`. That's 150 lines per file, 30 per level.
2. Subtopic labels: Science, Geography, Literature, Music, Food & Drink and Art & Architecture use the area names from the first line of their section 4 entry; History uses `region / era` (for example `Asia / medieval`); Sports uses the sport; Movies & TV uses `Film / type` or `TV / type` (for example `Film / quotes`). Use the same spelling every time.
3. Plan the whole category before writing any questions, so you can see every fact at once and place each at the right difficulty.
4. Run `python "docs/Question Bank/validate_bank.py" --plan "docs/Question Bank/v2/<file>_work/plan_t*.tsv"`. Fix every error. For each warning: if two lines are the same fact, replace one; if they are genuinely different, keep both.
5. Read the whole plan once more from top to bottom. Move any fact that sits in the wrong tier, replace any you are not certain of, and compare the subtopic shares with section 4.

### Phase 2: write the questions, one tier at a time

For each tier from 01 to 10:

1. Re-read this file and that tier's plan file.
2. Write `q_tNN.jsonl`: 150 lines, 30 per level, Q001–Q030. If one write is too long, split it into `q_tNN_a.jsonl` and `q_tNN_b.jsonl`.
3. Run `python "docs/Question Bank/validate_bank.py" --partial "docs/Question Bank/v2/<file>_work/q_t*.jsonl"`. Fix every error and deal with every warning.
4. Review every question in the tier against the checklist below, and fix what you find. If a fact turns out to be shaky, replace it with a new fact of similar difficulty, after searching the plan and question files (grep) to confirm it isn't already used.

**Checklist:** Is the keyed answer correct? Is every wrong option definitely wrong? Is every year and number in the question right? Is the answer the kind of thing asked for? Is any title or name ambiguous? Does it fit this tier? Can it be read in one go on a phone?

### Phase 3: assemble and finish

1. Join the files in order: `cat "docs/Question Bank/v2/<file>_work/"q_t*.jsonl > "docs/Question Bank/v2/<file>.jsonl"`
2. Run the validator on the final file without `--partial`. Fix until it prints `RESULT: PASS`, and check every remaining warning.
3. Give a short final report: number of questions, the validator summary, subtopic shares, anything you replaced or decided along the way, and any remaining warnings with the reason each is fine.
