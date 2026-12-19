// THE STORYLINE. This array is the only place that sets game order.
//
// Reorder chapters by moving entries in this array. Everything else follows:
//   - unlocks: a chapter opens when the chapter before it is finished
//   - decay:   art and UI polish degrade with the chapter's position
//   - nightmare: a chapter can name a nightmare game that plays after its
//     main game ("that night..."), e.g. Santa After Hours.
//
// Text comes from the storyline draft (project file story/storyline-draft-v2.md),
// which the storyline owns. [[slang|plain]] marks a slangy phrase (Unc mode
// shows the plain side), {name} is the player's mangled EULA name, {fx:parpN} is a quiet sound effect
// heard only when Read to me reaches that point (N 0..3 sets its length: 0 short, 1 medium,
// 2 long, 3 short and high; never shown), and {@role}
// is a member of the family cast (cast.js), filled in from private names.
// A page can be { nice, naughty } to pick by the player's verdict.
//
// Chapter fields
//   id         stable id (progress is stored per chapter id)
//   title      stave heading
//   pages      array of paragraphs, one storybook page each
//   segue      the abrupt line that drops the reader into the game
//   game       game id from games.js, or null for a story-only chapter
//   nightmare  optional game id played straight after `game`
//   decay      optional override 0..1; otherwise derived from position
//   penalty    false: this chapter's game never sends you to the nightmare
//   endings    { key: [lines] } ending lines after the game (see endingKey)

export const STORY = [
  {
    // Chapters 1 and 2 of the storyline draft run as one: the book opens on
    // Orientation, the EULA interrupts it, and Orientation resumes with the
    // mangled name (games/orientation hands off to the EULA and back).
    id: 'terms',
    title: 'The Terms of Reading',
    pages: [
      'Snow was falling, to begin with. There is no doubt whatever about that.',
      'This is a story for bedtime, and a bedtime story must be read to someone. So, before we begin: who are you? The book would like to know. It has a form.'
    ],
    segue: 'The glowing rectangle is a button. You press it with your finger. Your finger is the long bit at the end of your hand. We believe in you, [[Unc|dear]].',
    game: 'orientation',
    penalty: false,
    decay: 0,
    endings: {
      done: [
        'Profile saved. The elves have hung your ornament somewhere very safe. (Remember that.)',
        'Lovely cookie. Truly. The elves are [[lowkey|a little bit]] jealous.',
        'You are now officially [[the main character|the star]] of this book. There is no un-charactering. We checked.'
      ],
      tutorial: [
        "You needed the tutorial for the tutorial. That's okay. We made it just for you.",
        'Well done, [[Unc|sir or madam]]. You pressed the button. We are all very proud.'
      ]
    }
  },
  {
    id: 'stave-1',
    title: 'Stave One: The Glass Ornament',
    pages: [
      "It was Christmas Eve, and the whole family had gathered at Grandma's house, which smelled of cinnamon, wet coats, and a candle called Fireside Memories that Uncle {@candle} had lit at noon and nobody could put out. There were sixteen cousins, which is too many cousins for one living room and exactly the right number for Christmas.",
      "{name} sat in the corner with a phone, as was the custom of the age. \"Christmas,\" said {name}, without looking up, \"is [[mid.|overrated.]]\" Cousin {@teammate}, who had come over to ask if {name} wanted to play cards, stopped mid-step. Biscuit the dog left the room, although nobody had said a word, and a faint sound like a wet shoe was heard from the sofa{fx:parp0}. Nobody looked at Uncle {@candle}. [[The ick was immediate.|Everyone was a little put off.]]",
      "\"We're starting a game,\" said {@teammate}. \"You can be on my team.\" \"In a minute,\" said {name}. {@teammate} had heard \"in a minute\" every Christmas for three years. She smiled anyway, and saved a seat.",
      'Then Grandma came in from the cold carrying a box, and in the box, in tissue paper, lay the Glass Ornament: very old, very thin, and older than the house. "Would you carry it to the tree, dear?" said Grandma. "You\'ve the steadiest hands." This was [[cap|not true]]. But it was Christmas, and Grandma was being kind.',
      "The tree stood at the far end of the room. Between {name} and the tree stood the entire family, and every single one of them wished, more than anything in the world, to help. Cousin {@helper} was already on his feet with his arms out, as if the ornament were a baby, or a football. Cousin {@toast} offered to hold the box. Cousin {@organiser} offered to hold {@toast}. Every one of them was [[delulu|kidding themselves]] about how helpful they were."
    ],
    segue: "\"LET ME GET THAT,\" said everyone. {@helper} said it twice.",
    game: 'fragile',
    decay: 2 / 11,
    endings: {
      delivered: [
        'The Glass Ornament reached the tree in one piece, and Grandma wept a little. The good kind.',
        'Delivered. Twelve relatives are now telling the story of how they helped. [[Main character behavior.|They all think they were the hero.]]',
        "Not a scratch. {@helper} will still be telling everyone he helped at Easter. He did, in fairness, cheer very loudly."
      ],
      shattered: [
        'The Glass Ornament reached the tree in several pieces, which Grandma said gave it character.',
        "Shattered. Grandma says it's fine. Grandma's left eye is doing the thing. [[It's giving disappointed.|She looks disappointed.]]",
        'It survived two wars, four house moves and a cat. It did not survive you. [[Big L.|What a loss.]]'
      ],
      timeout: [
        'You were still in the doorway when the tree started to drop its needles.',
        'Out of time. Cousin {@cookie} carried it the rest of the way, and he will be [[yapping|going on]] about it until Easter.'
      ]
    }
  },
  {
    id: 'stave-2',
    title: 'Stave Two: The Pickle',
    pages: [
      "Now, in Grandma's family there was a tradition even older than the ornament. A glass pickle was hidden on the tree, and whoever found it on Christmas morning got one extra present and the right to be insufferable until New Year. Cousin {@champ} had found it three years running, and accepted the title each year with the calm of a true champion. [[A certified W.|A proper win.]]",
      "But this year the pickle was not on the tree. It was, Grandma believed, somewhere in the ornament bin. The bin was roughly the size of a hot tub. And Grandma, for reasons she declined to explain, had bought a dozen rubber pickles \"as decoys.\" Cousin {@decoy}, who had helped her hide them, was studying the ceiling very hard and trying not to laugh. Aunt {@bin}, keeper of the ornament box, had labelled the bin MISC (GOOD). It was [[lowkey|quietly]] diabolical.",
      '"The real one doesn\'t squeak," said Grandma, settling into her wingback chair with her book and her reading glasses, which were on her head. "You\'ll know it when you find it, dear. Mind the good laundry basket." Somewhere behind her chair there was a small, polite squeak{fx:parp3}, which was not a pickle. Grandma turned a page. Then she went back to her book, [[unbothered, moisturized, in her lane.|perfectly calm and minding her own business.]]',
      "\"Good luck,\" said {@champ}, with her nose very slightly wrinkled, from behind a mug of Aunt {@cocoa}'s cocoa, which is the best cocoa in the family and possibly the world. She did not sound as if she needed any. [[The aura was immaculate.|She was very calm about it.]]"
    ],
    segue: 'SQUEAK.',
    game: 'grandmas-good-ornaments',
    decay: 3 / 11,
    endings: {
      found: [
        'The pickle! It did not squeak. You are insufferable until New Year, as is your right. [[W.|A win.]]',
        'Grandma didn\'t even look up from her book. "Told you you\'d know, dear." [[Grandma\'s aura is unmatched.|Grandma is extremely cool.]]',
        'Pickle secured. The decoys have been asked to leave the premises.',
        "{@champ} shakes your hand. Then asks for a rematch next year. Then asks for a rematch now."
      ],
      timeout: [
        "Grandma found it. It was in her cardigan pocket. She doesn't know how it got there. She is lying.",
        'The pickle remains at large. Somewhere in that bin, something is very quietly not squeaking. [[Sus.|Suspicious.]]',
        'You binned eleven decoys and zero pickles. [[Massive L.|A real loss.]]',
        "{@champ} found it in four seconds without putting her cocoa down. [[Diff.|She's just better at this.]]",
        "{@decoy} finally lets the laugh out. He has been holding it in since lunch."
      ]
    }
  },
  {
    id: 'stave-3',
    title: 'Stave Three: The Photograph',
    pages: [
      "By evening the family had eaten, argued about the oven, and eaten again. Then Aunt {@photo} stood up and spoke the six most frightening words in the English language: \"Okay, everybody, one quick family photo.\" Cousin {@organiser} was at her side at once, sorting everyone by height \"and then by vibes.\" It was [[giving hostage situation|starting to feel like a hostage situation]].",
      "There was a sound like a herd of deer hearing a twig snap. Grandpa and Uncle {@garage} remembered something urgent in the garage. Uncle {@oven} was still arguing about the oven. Uncle {@lights} was up a ladder outside, fixing the lights, and was therefore technically in the window of every photo. Cousin {@cookie} discovered a cookie, which was technically Grandpa's. [[Fanum tax.|He took a bite anyway.]] Cousin {@photobomb} had already struck a pose, which was not the pose for this photo, or for any photo. Biscuit, who had never once sat on command, sat in Grandpa's chair, and Cousin {@dog}, who had been told to hold Biscuit, was somehow now being held by Biscuit.",
      "\"{name},\" said Aunt {@photo}, pressing the camera into a pair of reluctant hands, \"you're good with phones.\" And {name}, who had [[a great deal of aura|a great deal of confidence]] and no experience whatsoever, said, \"How hard can it be?\"",
      "Outside, very faintly, there were sleigh bells. Nobody looked up. Nobody ever does. Only {@teammate} glanced at the window, and then at {name}, as if to say: did you hear that? {name} was looking at the phone."
    ],
    segue: "Everybody say \"cheese.\" Grandma, eyes OPEN. {@photobomb}, normal face. {@cookie}. MAX. [[Lock in!|Pay attention!]]",
    game: 'fam-photo',
    decay: 4 / 11,
    endings: {
      clean: [
        "Everyone in frame, eyes open, facing forward. [[It's giving magazine cover.|It looks like a magazine cover.]] Frame it. It will never happen again.",
        "A usable family photo. Aunt {@photo} is so happy she's crying, which ruined the next one."
      ],
      sleigh: [
        "Is that a sleigh in the window? Nobody believes you. But you've [[got him in 4K|got photographic proof]]."
      ],
      kept: [
        "Grandpa's elbow, Biscuit's tail, and the back of Cousin {@cookie}'s head. Aunt {@photo} is calling it \"artistic.\" [[Aunt {@photo} is delulu.|Aunt {@photo} is kidding herself.]]",
        "This is going on the Christmas card. Yes, this one. Aunt {@photo} has already printed two hundred.",
        "Grandma blinked. Grandma has blinked in every photo since 1971. It's a gift.",
        "{@photobomb} is in this one as a blur, a thumbs up and one eyebrow. Honestly? Best one yet.",
        "Cousin {@toast} starts a toast to the photo. It goes on so long the flash recharges twice."
      ]
    }
  },
  {
    id: 'stave-4',
    title: 'Stave Four: The Hall That Would Not End',
    pages: [
      "At last Uncle {@narrator}, who read the bedtime story every year and did all the voices, sent every cousin up to bed, and the house went quiet. {name} got the little room at the top of the stairs, the one with the wallpaper that looked as if it were watching, and shared it with Cousin {@storyteller} and Cousin {@snorer}. [[It was not the vibe.|It was not a nice feeling.]]",
      "{@storyteller} told the scary story about the hallway (the long one, that only appears on Christmas Eve), and then fell asleep in the middle of his own last sentence. {@snorer} was already snoring in the bottom bunk like a very small tractor. A note slid under the door in {@teammate}'s handwriting: cards tomorrow? you can be on my team. {name} put it in a pocket.",
      'Upon the shelf above the bed sat an elf: the little paper elf from the front of this book, as flat as a gingerbread man and about as talkative. Jacob Shelfley had sat upon that shelf, unmoving, for seven years. He was not dead, to begin with. He was simply on a shelf, which for an elf is much the same thing.',
      'At the stroke of midnight, Jacob\'s paper head creaked to one side. "Hear me," he said, flapping slightly in the draft and rattling a chain of tinsel that ran down the wall, across the floor, and some distance under the bed. "Tonight you will be visited by Three Spirits."',
      '"[[Bet,|Okay,]]" said {name}. And then Jacob Shelfley did a thing that no elf on any shelf had ever done. He turned around. All the way around. He had a back. He had a side. He had, for the first time in seven years, depth. He looked at his own hands, which were now round, and said, "Oh, that\'s much better. [[I\'m so back.|I\'m back to my best.]]"',
      '(Production note: the entire remaining art budget for this book has been spent on Jacob. Please enjoy him. Everything after this is cardboard.)',
      '"Also," said Jacob, hopping down from the shelf and landing with a lovely little bounce, "Santa is in the hallway. He is checking his list. [[He is not playing.|He is serious.]] Whatever you do, [[don\'t make it weird|don\'t make eye contact]]."',
      'And {name} found that the bedroom door now opened onto a hallway that had not been there at dinner, and that was a great deal longer than the house.'
    ],
    segue: "Collect the bells. Find the real front door. He knows when you've been sprinting.",
    game: 'santas-coming',
    decay: 5 / 11,
    endings: {
      escaped: [
        "Escaped. {@storyteller} wakes up just long enough to mumble \"told you about the hallway\" and goes back to sleep.",
        'You found the real front door. Behind you, in the hall, Santa sighs and crosses something off a list.',
        'Three bells, one small crime for the road, and out the door. [[Santa respects the grind.|Santa respects the effort.]] Santa is also writing it down.',
        "Escaped. Jacob gives you a slow, beautifully animated nod. He is very proud of how it looks. [[He's aura farming.|He's showing off.]]"
      ],
      caught: [
        "Santa caught you. He didn't say anything. He just tucked you in, very firmly.",
        "Caught. {@snorer} slept through the whole thing. {@snorer} would sleep through a sleigh landing on the roof. He has.",
        "Caught. You looked him right in the eye. Jacob specifically told you not to do that. [[Skill issue.|That one's on you.]]"
      ],
      composure: [
        'You lost your composure and hid in a cupboard. It was the airing cupboard. Warm, at least.',
        "Composure gone. You've been [[crashing out|panicking]] for ten minutes in a room that is mostly curtains."
      ]
    }
  },
  {
    id: 'stave-5',
    title: 'Stave Five: The First of the Three Spirits',
    pages: [
      "{name} burst through the front door and was, quite unaccountably, back in bed. The clock said one. Beside the bed stood a small, strange figure, like a child and also like a very old man, holding a sprig of holly and a slightly bent pitch pipe.",
      "\"I am the Ghost of Christmas Past,\" it said. \"Long past?\" asked {name}. \"Your past. Also Santa's.\" \"[[Say less.|Understood.]]\" And they flew out of the window.",
      "First the Ghost showed {name} a church hall, six Christmases ago, with a nativity play in progress. A very small Cousin {@sheep} was playing a sheep and would not stop saying \"baa,\" not even during the quiet bit. At the back stood a very small Cousin {@scooter}, who was always the one sent to find {name} at parties, holding {name}'s hand. \"You were happy then,\" said the Ghost. \"[[No phone, no problems.|You didn't have a phone yet.]]\" Then: \"Further back. Your past is short. Santa's is much longer.\" And they flew on, to the North Pole of long ago.",
      'There, in a draughty school hall hung with paper chains, stood a gangly young Santa, aged sixteen and three-quarters, with [[zero rizz|no charm whatsoever]] and a very thin moustache, clutching a handbell at the very end of the North Pole Junior Choir. "He was asked to leave the choir four times," said the Ghost fondly. "[[He is so cooked.|He is in a lot of trouble.]]"',
      "At the front, the choirmaster, an elf in a velvet waistcoat who hummed every carol a little early and reminded {name}, strangely, of Aunt {@carols}, tapped her baton. \"From the top. And IN TIME, this year.\" Young Santa's handbell rolled off the stage. A tiny parp{fx:parp0} came from the back row of the choir, and every elf looked at the ceiling at exactly the same time. The choirmaster's baton swung round and pointed at {name}. \"You. You have hands. You're in.\""
    ],
    segue: "The bells aren't the problem. Count yourself in.",
    game: 'carol-skill-issues',
    decay: 6 / 11,
    endings: {
      encore: [
        'The choirmaster lowers her baton and says nothing, which from a choirmaster is a standing ovation. [[You ate.|You did brilliantly.]]',
        'Encore! Young Santa claps along, slightly off the beat. The Ghost pretends not to notice.',
        'Young Santa asks for your autograph. Then asks how you did that. Then sulks.',
        "Somewhere, six Christmases ago, small {@sheep} says \"baa\" exactly on the beat. Finally."
      ],
      completed: [
        'You finished. The carol also finished. Not at the same time, but close.',
        'The audience applauds politely, the way people applaud at a recital they were made to attend.'
      ],
      failed: [
        'The choirmaster has snapped her baton. It was her good baton.',
        'Young Santa is back in the choir. You have been asked to leave. [[Skill issue.|You were not very good.]]'
      ]
    }
  },
  {
    id: 'stave-6',
    title: "Stave Six: Old Fuzzywig's",
    pages: [
      'Next the Ghost showed {name} a warehouse, warm and bright, with a fiddler in the corner and a long table white with flour. "Why, it\'s old Fuzzywig\'s!" said the Ghost. "Your Grandma worked here one Christmas, when she was younger than you. She [[ate|was brilliant]], apparently."',
      'Old Fuzzywig ran the finest cookie-cutting and parcel concern north of the Arctic Circle. Every cookie was cut by hand, exactly along the line, and packed nose-up for shipping so that it arrived the way it was meant to. "Not crumbs," said Fuzzywig. "We do not ship crumbs. [[Crumbs are not the vibe.|Crumbs are unacceptable.]]"',
      "Then the warehouse blurred, and it was Grandma's kitchen, many Christmases later, and around the big table sat a crowd of children with flour on their noses: young {@candle}, {@narrator}, {@oven}, {@photo}, {@cutters}, {@bin}, {@garage}, {@carols}, {@gingerbread} and {@milk}. {@cutters} had the good cookie cutters and was not sharing them. {@gingerbread}'s gingerbread house was leaning. {@milk} was passing cookies under the table to whoever looked hungriest. \"Your aunts and uncles,\" said the Ghost, \"back when they were the cousins.\" Young Grandma, floury to the elbows, looked straight at {name} and winked, which should not have been possible.",
      "And there on the table lay a stencil that {name} knew at once: the very cookie from the first page of this book. (Editor's note: callback!! [[this goes hard|this is great]]. delete this note before printing)"
    ],
    segue: '"No more work tonight!" cried Fuzzywig. Then: "Kidding. Trace these. Two thousand of them. Ships at dawn."',
    game: 'cookie-cutter',
    decay: 7 / 11,
    endings: {
      good: [
        "Young Aunt {@cutters} inspects your batch and nods once. She still won't lend you the good cutters.",
        'Two thousand cookies, nose-up and shipshape. Fuzzywig did a little jig. It went on too long. [[Respectfully, cringe.|Respectfully, embarrassing.]]',
        "[[You ate and left no crumbs.|You did it perfectly.]] Literally. Not one crumb shipped. Fuzzywig says you can come back next Christmas. And the next. Forever. It's a contract now."
      ],
      poor: [
        'Crumbs. We shipped crumbs. Fuzzywig has gone for a lie down.',
        'Your cookies arrived upside down and in pieces. The customer review just says "[[mid|average]]."',
        'You traced those like you were on a moving train. During an earthquake. In mittens.'
      ]
    }
  },
  {
    id: 'stave-7',
    title: 'Stave Seven: The Second of the Three Spirits',
    pages: [
      'The clock struck two, and something in the house let out a long, thoughtful note, like a tuba being let down gently{fx:parp2}. The bedroom was gone. In its place was a hall heaped to the ceiling with turkeys, puddings, wreaths, gingerbread, candy canes, tinsel and ornaments, and upon the heap sat a jolly giant in a green robe, holding a torch shaped like a horn of plenty.',
      '"I am the Ghost of Christmas Present!" he boomed. "Look upon me!" {name} looked. He was [[glazing himself|bragging]] quite a lot. [[Main character energy.|He clearly thought he was the star.]]',
      "\"But first,\" said the Ghost, \"look down.\" And through the floor, as if it were glass, {name} saw the living room as it had been that very evening, while {name} was on the phone. Cousin {@toast} was giving his toast, the same as every year, much too long and full of love, and halfway through it he said, \"and to {name}, who's upstairs, but still counts.\" {@dog} was teaching Biscuit to sit, \"for when {name} comes down.\" {@organiser} was wrapping a present with {name}'s name on it, very neatly. {@stocking} was hanging a stocking with {name}'s name on it, spelled correctly, which is more than the Department ever managed. {@scorekeeper} was keeping score at the card table, and had written {name} in at the top, \"just in case.\" {@papercraft} held a paper ornament she had made for {name}, and a window was opened, for reasons no one discussed,, and kept checking the stairs. And at the card table, {@teammate} had dealt a hand to an empty chair. [[That's lowkey wholesome.|That's actually very sweet.]]",
      '"Somewhere in all this," said the Ghost, waving a drumstick at the heap, "is your ornament. The one you made. Everybody\'s is in here. Christmas Present is very crowded. I lost my keys in it in 1974. [[It\'s giving hoarder.|It\'s a bit of a hoard.]]"',
      'The candles were burning down. Teh Ghost was not going to help. he was too busy [[yapping|talking]].'
    ],
    segue: 'Find it before the candles go out. Pinch to zoom. Do not eat the table. [[Fr.|Seriously.]]',
    game: 'hidden-find',
    decay: 8 / 11,
    endings: {
      cleared: [
        'Found it. Your ornament, exactly as you made it, only slightly sticky from the pudding.',
        "Every target found. [[Goated.|Brilliant.]] The Ghost is very proud, and asks if you've seen his keys."
      ],
      timeout: [
        'The candles went out. Your ornament is still in there, somewhere under a turkey, waiting.',
        "Time's up. The Ghost found your ornament for you and hung it on his own tree. It's his now. [[Fumbled.|You lost it.]]",
        'You tapped the same candy cane fourteen times. It was not your ornament. It was never your ornament.'
      ]
    }
  },
  {
    id: 'stave-8',
    title: 'Stave Eight: The Sorting',
    pages: [
      'Then the Ghost took {name} to the North Pole as it is today. Not the cozy workshop from the cards, but a vast, cold arena where every ornament in the world was being sorted into six enormous pipes, and it was going [[terribly, no cap|terribly, honestly]].',
      'Beneath his robe the Ghost kept two thin, grey children. "Spirit, are they yours?" "They are everyone\'s," said the Ghost. "This boy is Doomscroll, and he has terminal [[brainrot|internet poisoning]]. This girl is Want. Beware them both." Doomscroll looked up from his phone. He was [[chronically online|on his phone far too much]]. It was {name}\'s phone. [PLACEHOLDER: make this bit more moving]',
      '"The pipes are backed up," said the Ghost. "The elves are on their fourth shift. Somebody has to sort this lot before morning. [[It\'s grind time.|Time to work hard.]]"'
    ],
    segue: 'Grab. Aim. Throw. The striped ones do NOT go in the dotted pipe.',
    game: 'ornament-pool',
    decay: 9 / 11,
    endings: {
      clear: [
        'Every ornament sorted. The elves get to go home for the first time since October. [[Huge W.|A big win.]]',
        "Cleared! The Ghost says you're [[built different|unusually good at this]]. Doomscroll didn't look up.",
        "Sorted with the precision of Aunt {@bin}, who labels her sock drawer.",
        'Perfect sort. Jacob pops in, does one smug 3D spin, and leaves without explaining why.'
      ],
      timeout: [
        "Time's up. The pipes are still backed up, and an elf has been hit by a dotted bauble. He'll be fine. Probably.",
        'Half sorted. [[Mid.|Average.]] The elves will finish on their fifth shift. They asked us to pass on a message. We have decided not to.'
      ]
    }
  },
  {
    id: 'stave-9',
    title: 'Stave Nine: The Last of the Spirits',
    pages: [
      "The Phantom came slowly, gravely, silently. It wore a long black hood, and a lanyard, and it did not speak. It only pointed. [[Zero yapping. All aura.|It said nothing. It didn't need to.]]",
      'It pointed at a calendar. The calendar said DECEMBER 26.',
      'It pointed at a line. The line went out of the department store, around the car park, and into the sea. Every person in it held a gift and a crumpled receipt, and none of the receipts matched any of the gifts. [[Not a single W in sight.|Not one success anywhere.]]',
      "Then it pointed at a phone. On the screen was the cousins' photo from December 26: fifteen cousins squeezed onto Grandma's sofa, and a gap at the end where someone should have been. {@teammate} was still saving the seat. In {@papercraft}'s coat pocket, a little crumpled now, was a paper ornament with {name}'s name on it. \"Spirit,\" said {name}, very quietly. \"Tell me I can still change this.\" The Phantom said nothing. It never does.",
      '"Spirit!" cried {name}. "Are these the shadows of things that WILL be, or things that MAY be?" The Phantom pointed at a sign: NO RETURNS WITHOUT RECEIPT. [TODO: scary description goes here. ran out of time, [[its giving unfinished|it looks unfinished]], its fine]'
    ],
    segue: 'NEXT! Match the receipt to the gift. "Formalwear for leftover gravy." Go.',
    game: 'gift-receipt-required',
    decay: 10 / 11,
    endings: {
      cleared: [
        'Every receipt matched. The Phantom nods once, then points at the line, which is somehow longer.',
        'All done. The clerk says "Thank you for shopping with us" in a voice with no hope left in it.'
      ],
      timeout: [
        "Store's closed. You're still holding a gravy boat in a bow tie. It's yours now. No returns. [[It's giving regift.|Regift it next year.]]",
        'The Phantom points at you. Then at the line. You understand. You are the line now.'
      ]
    }
  },
  {
    id: 'stave-10',
    title: 'Stave Ten: The End of It',
    pages: [
      '{name} woke. Sunlight. The bedroom was just a bedroom, and the shelf was just a shelf. Jacob was back on it, still magnificently three-dimensional, the only thing in the room with proper lighting. He looked, perhaps, a little smug. [[Aura: maxed.|Extremely pleased with himself.]]',
      "{name} threw open the window and shouted to a kid going past on a scooter. It was Cousin {@scooter}, who had been sent to find {name}, as always. \"What day is it?\" \"It's Christmas Day, [[Unc|sir]],\" said {@scooter}.",
      "{name} ran downstairs and hugged Grandma, and sat down in the seat {@teammate} had been saving, and said, \"Deal me in.\" {@teammate}'s face did something wonderful. {@papercraft}'s paper ornament went on the tree, right at the front. {@champ} handed over the pickle crown, just for today (the pickle had been in Grandma's cardigan pocket all along, and {@decoy} finally confessed to the decoys). {@sheep} laughed at exactly the right moment, the way he always does. {@stocking} pointed at the stocking, and {@scorekeeper} crossed out \"just in case.\" Uncle {@lights} had got the outside lights working at last, all of them, for about four minutes. Aunt {@milk} had left out milk for Santa and a second, smaller cookie \"for the elf,\" and the second cookie was gone.",
      "Then Aunt {@photo} said \"one quick family photo,\" and for once nobody ran. Nearly everyone was looking at the camera. {@photobomb} was a blur. Biscuit sat, for {@dog}, for the first time in recorded history, and then sat in Grandpa's chair. Nobody minded. It was [[lowkey the best photo ever|quietly the best photo ever]].",
      "and {name} kept christmas well ever after, if anyone alive did. bah, [[mid|humbug]]? never again. it was [[peak|wonderful]]. \"merry christmas everybody,\" said Cousin {@cookie}, through a cookie. {@toast.lc} started a toast. nobody stopped him.",
      { nice: 'and up on the shelf, jacob gave a small, perfectly rendered thumbs up. [[slay|well done]].',
        naughty: 'and in the stocking was one lump of coal, beautifully modeled. second best looking thing in the book. [[L + ratio.|A loss, and everybody agrees.]]' },
      "THE END. read by uncle {@narrator.lc}, who did all the voices. even jacob's. book delivered 11:58pm dec 24. 2 min early. elves on vacation. do not contact. [[we're so done|we are finished]]"
    ],
    segue: 'Roll the credits. It starts with Jingle Bells. It does not stay Jingle Bells.',
    game: 'credits',
    penalty: false,
    decay: 1,
    endings: {
      any: [
        'Thanks for playing. The elves are now legally allowed to sleep.',
        "Post-credits scene: there isn't one. We spent the budget on Jacob.",
        'DJ Krampus will be back next year. [[Nobody asked.|Nobody requested that.]]',
        'Your final naughty score has been sent to the Department. They replied "lol."'
      ],
      stayed: [
        "You stayed for the whole credits. Nobody does that. [[Real one.|That's loyal of you.]] Santa noticed. That last Floss was for you."
      ]
    }
  }
];

// DELETED SCENES: games that are not in the story order but stay playable,
// listed under Contents. Same fields as a chapter, plus:
//   after   the story chapter that unlocks the scene when it is finished
//           (it also lends the scene its decay and its spelling of {name})
// Order here is the order on the Contents page. Moving a game between the
// story and this list is a matter of moving its entry.
// Runs count like any chapter's: points, tickets and Santa After Hours.
// Set `penalty: false` on a scene to keep Santa away from it.
export const EXTRAS = [
  {
    id: 'deleted-unstable',
    title: 'Deleted Scene: The Ornament That Got Away',
    after: 'stave-1',
    pages: [
      "(Editor's note: in an early draft, Grandma's glass ornament rolled off the table in Stave One and kept going, down the hall, down the stairs and into a tabletop maze that the elves insist was always in the basement. Test readers found it upsetting. It is printed here, in the back, where it can't hurt anyone.)",
      "The ornament rolled. The house tilted. Somewhere below, a gingerbread bridge creaked. It was one of Uncle {@gingerbread}'s. They always creak. [[Gravity has entered the chat.|Gravity was not on your side.]]"
    ],
    segue: 'Tilt your phone to roll it home. The elves accept no liability.',
    game: 'festively-unstable',
    endings: {
      flawless: [
        "Not one fall. Grandma's ornament is home and has no idea anything happened. Keep it that way.",
        'Flawless. The ornament is [[lowkey|quietly]] smug about it.'
      ],
      escaped: [
        'It reached the star. It is scuffed, dizzy and slightly sticky, but it reached the star.',
        'Home at last. Grandma counts her ornaments. Grandma counts them again.'
      ],
      chaotic: [
        'It made it, technically, after a tour of every hole in the basement. [[That was chaotic, fr.|That was a mess.]]'
      ],
      timeout: [
        'Time\'s up. The ornament has settled in the basement and is not taking calls.',
        'You are being outplayed by a sphere.'
      ]
    }
  },
  {
    id: 'deleted-parking',
    title: 'Deleted Scene: The Driving Test',
    after: 'stave-5',
    pages: [
      "(Editor's note: this scene was cut from Stave Five for time, and because the elf in the high-visibility scarf would not stop calling our office. Uncle {@oven}, who once parked the family car in Grandma's hedge, would like it noted that the hedge moved first. It is printed here, in the back, where nobody reads.)",
      'The Ghost of Christmas Past took {name} to the goods-in dock of long ago, where a gangly young Santa, aged sixteen and three-quarters, sat white-knuckled in a sleigh with a trailer full of presents hitched behind. "He failed the parking test four times," said the Ghost fondly. "[[He is so cooked.|He is in a lot of trouble.]]"',
      'On the pavement an elf in a high-visibility scarf waved both arms. "Bring it to MY right!" it called. "No, MY right!" It was the most [[NPC|robotic]] advice ever given.'
    ],
    segue: 'Take the reins. Mirror, signal, reindeer.',
    game: 'parallel-parking',
    endings: {
      parked: [
        'Parked. The elf takes full credit. "It was my directions," it says. [[Cap.|That\'s a lie.]]',
        'Perfect. Young Santa wept. The Ghost wept. A reindeer looked mildly impressed, which for a reindeer is weeping.',
        'Parked first try? Young Santa is [[lowkey|secretly]] furious.'
      ],
      'bump-limit': [
        "The crates have filed a complaint. Jingle Mutual has raised your rates, and you don't even own a sleigh.",
        'Young Santa failed his test for the fifth time. You have changed history. Badly. [[You fumbled the bag.|You blew it.]]'
      ],
      timeout: [
        'Time\'s up. The trailer is still at ninety degrees. The elf is still shouting "MY right!"',
        'The Ghost of Christmas Past has seen many things. It has never seen a sleigh parked on a crate before.'
      ]
    }
  }
];

// Every page the book can open: the story, then the deleted scenes.
// The shell's chapter index runs over this list.
export const BOOK = [...STORY, ...EXTRAS];

export function isExtra(index) { return index >= STORY.length && index < BOOK.length; }

// The story chapter a page belongs to: itself, or the chapter that unlocks a
// deleted scene. Used for decay and the spelling of {name}.
export function homeIndex(index) {
  return isExtra(index) ? Math.max(0, chapterIndex(BOOK[index].after)) : index;
}

// A story chapter opens when the one before it is done; a deleted scene
// opens when its `after` chapter is done.
export function isOpen(index, completed) {
  return isExtra(index) ? !!completed[BOOK[index].after] : isUnlocked(index, completed);
}

// Ending lines for games that are not a chapter's main game (the EULA runs
// inside Orientation; Santa After Hours is the penalty). Same shape as a
// chapter's `endings`.
export const GAME_ENDINGS = {
  'eula': {
    certified: [
      'Compliance Certified. The Department is shocked. The Department has opened an investigation into how.',
      "Your certificate has been issued in the name of {name}. The Department regrets nothing. [[It's not that deep.|It's not a big deal.]]",
      'Certified. [[You ate that.|You did that perfectly.]] Frame it. You will never be this compliant again.'
    ],
    provisional: [
      'Provisional Clearance. Temporary default settings will apply until proper calibration can be achieved. It will not be achieved.',
      'You bypassed a step. The Department noticed. The Department notices everything, {name}.',
      'Cleared, technically. Like a cookie picked up off the floor inside five seconds. [[Kinda sus.|A bit suspicious.]]'
    ]
  },
  'santa-after-hours': {
    clean: [
      'You held your breath behind a present until the jingling stopped. Points kept. Santa wrote something down anyway.',
      "Forty-five seconds, not a scratch. Santa does a slow clap from somewhere you can't see. That's somehow worse. [[Aura plus one thousand.|You looked very cool doing that.]]",
      'Survived. The Department has downgraded you from "Referral" to "Person of Interest."'
    ],
    caught: [
      "He found you. He didn't say a word. He just did the Floss, very slowly, and took {cut} points.",
      'Caught {catches} times. Santa took {cut} points "for the elves." The elves have not seen a penny.',
      'You survived, mostly. Your points did not, mostly. [[Santa took the Fanum tax.|Santa helped himself to a share.]]'
    ],
    rent: [
      'Santa has stopped chasing you and started charging rent. {cut} points.',
      'Visit {visits}, caught again. Santa is on first-name terms with you now. He still calls you {name}. He knows what he did.'
    ]
  }
};

// Pick an ending line for a finished run. Keys: details.ending (or the
// game's details.outcome) if the chapter has it, else good/poor (poor =
// failed or under par), else any.
export function endingKey(result, game, endings) {
  if (!endings || !result) return null;
  const own = [result.details?.ending, result.details?.outcome].find(k => k && endings[k]);
  if (own) return own;
  if (endings.good || endings.poor) {
    const best = bestPossible(result, game);
    const poor = result.details?.failed === true || (best && result.nice < PENALTY.belowShare * best);
    return poor ? (endings.poor ? 'poor' : 'any') : (endings.good ? 'good' : 'any');
  }
  return endings.any ? 'any' : Object.keys(endings)[0] || null;
}

export function endingLine(result, game, endings, rand = Math.random) {
  const key = endingKey(result, game, endings);
  const list = key && endings[key];
  return list?.length ? list[Math.floor(rand() * list.length)] : null;
}

// THE PENALTY NIGHTMARE. Santa After Hours is a scary penalty that can fire
// after a chapter's game, and it gets harder every time it repeats (see
// games/santa-after-hours/game.js). The storyline owns these rules; tune
// them here. While a penalty is pending the book will not turn the page:
// you cannot skip a nightmare you earned.
//
// Triggers (any one):
//   failed       the game reported details.failed === true
//   belowShare   nice points under this share of the run's best possible score
//                (details.bestPossible for the chosen difficulty, else maxNice)
//   naughtyEvery the player's running naughty total crosses a multiple of this
//   quit         the player left a game without finishing it
// Limits:
//   oncePerGame  true: a game can trigger the penalty at most once, ever.
//                Off: the design says the nightmare is repeatable, so every
//                replay can trigger it again (it gets harder each visit).
//   a chapter opts out with `penalty: false` (EULA, Orientation, Credits)
//   a chapter can force a nightmare every time with `nightmare: '<game id>'`
export const PENALTY = {
  game: 'santa-after-hours',
  failed: true,
  belowShare: 0.35,
  naughtyEvery: 500,
  quit: true,
  oncePerGame: false,
  // The stake Santa plays for: the better of this run's nice and your best
  // on that game, so a quit or a failed run (often 0 points) still has
  // something to lose. Never less than minStake, never more than maxStake.
  minStake: 250,
  maxStake: 1500,
  // Interrupt line and segue per visit (1st, 2nd, ...). From the sixth visit
  // on, `later` rotates. {name} and {visits} are filled in.
  lines: [
    { line: "Somewhere in the house, a bell rang that should not have. The Department has filed a Naughty List Referral in the name of {name}. Santa has been informed. Santa is on his way. Santa is, technically, off the clock. [[It's giving final boss.|It feels like the last level of a video game.]]",
      segue: 'Stay out of his sight for 45 seconds and you keep your points. [[Bet?|Deal?]]' },
    { line: "The lamps down the hallway flicker on: amber, red, amber. Santa remembers you. [[You live in his head rent free.|He hasn't stopped thinking about you.]] He has brought a slightly bigger sack.",
      segue: 'Find cover. Crouch. Do not look at the face.' },
    { line: 'The story stops mid-sentence. The pages smell of cinnamon and something underneath the cinnamon. "Ho," says a voice down the hall. Just the one "ho." That is worse. [[The vibes are off.|Something is very wrong.]]',
      segue: "Forty-five seconds. You've done it before. [[Lock in.|Concentrate.]]" },
    { line: 'Santa has cancelled his other appointments. [[He is locked in.|He is completely focused on you.]]',
      segue: "He's faster now. You are not. [[It's giving cardio.|This counts as exercise.]]" },
    { line: 'The narrator would like it on the record that the narrator warned you. The narrator is now also hiding behind a present. Scoot over. [[This is not very demure of us.|This is not very dignified of us.]]',
      segue: 'Shh.' }
  ],
  later: [
    'santa again. the elves wrote this one at 3am. [[ong|honestly]] run',
    '[INSERT SCARY LINE] (we used them all up)',
    "He's not even mad. He's just [[disappointed, fr.|disappointed. Truly.]]",
    'Visit number {visits}. Santa has started a loyalty card for you.',
    "[[Six seven.|Sixty-seven.]] That's not the visit number. We just panicked."
  ],
  // "What Santa saw": one line in front of the interrupt, by the game that sent you.
  saw: {
    'fragile': 'Santa heard the glass.',
    'grandmas-good-ornaments': "Santa found the pickle. [[It's his now, no cap.|It's his now, honestly.]]",
    'fam-photo': 'Santa is in the photo now. Santa was always in the photo.',
    'santas-coming': 'Out of the endless hall, into another one.',
    'carol-skill-issues': 'Santa heard what you did to that carol. All of it.',
    'festively-unstable': 'Santa watched you lose an argument with gravity.',
    'parallel-parking': "Santa saw the dent. It is his sleigh. [[You're cooked.|You're in serious trouble.]]",
    'cookie-cutter': 'Santa received your cookies. In crumbs.',
    'hidden-find': 'Santa found your ornament first.',
    'ornament-pool': 'Santa watched you throw a striped one into the dotted pipe.',
    'gift-receipt-required': 'Santa has your receipt.'
  }
};

// Should this finished (or quit) run send the player into the nightmare?
//   chapter  the story chapter the game belongs to
//   result   { gameId, nice, naughty, details } or { gameId, quit: true }
//   game     registry entry for result.gameId
//   p        progress() (uses p.penalized and p.naughtyTally)
//   naughtyBefore  running naughty total before this run
export function nightmareFor(chapter, result, game, p = {}, naughtyBefore = 0) {
  if (!chapter || !result || result.gameId !== chapter.game) return null;
  if (result.gameId === PENALTY.game) return null;
  // A free skip (phone too old for the game) never wakes the nightmare.
  if (result.skipped || result.details?.skipped) return null;
  if (chapter.nightmare) return { game: chapter.nightmare, reason: 'pairing' };
  if (chapter.penalty === false) return null;
  if (PENALTY.oncePerGame && p.penalized?.[result.gameId]) return null;
  let reason = null;
  if (PENALTY.quit && result.quit) reason = 'quit';
  else if (PENALTY.failed && result.details?.failed === true) reason = 'failed';
  else if (bestPossible(result, game) && result.nice < PENALTY.belowShare * bestPossible(result, game)) reason = 'low score';
  else if (PENALTY.naughtyEvery && Math.floor((naughtyBefore + (result.naughty || 0)) / PENALTY.naughtyEvery) > Math.floor(naughtyBefore / PENALTY.naughtyEvery)) reason = 'naughty';
  return reason ? { game: PENALTY.game, reason } : null;
}

// Points at stake in the nightmare after this run (see PENALTY.minStake).
export function nightmareStake(result, best) {
  const own = Math.max(0, Number(result?.nice) || 0), top = Math.max(0, Number(best?.nice) || 0);
  return Math.min(PENALTY.maxStake, Math.max(PENALTY.minStake, own, top));
}

// The low-score line scales with what this run could have earned. A game
// with difficulties reports details.bestPossible (the chosen difficulty's
// top score), so an easy mode is not punished twice. Otherwise the cap.
export function bestPossible(result, game) {
  const own = Number(result?.details?.bestPossible);
  if (Number.isFinite(own) && own > 0) return Math.min(own, game?.maxNice || own);
  return game?.maxNice || 0;
}

// The interrupt for a visit (1 = first): { line, segue }. From the sixth
// visit the `later` lines rotate. {visits} is filled in here; {name} by the book.
export function nightmareLine(visit) {
  const n = Math.max(1, Math.floor(visit) || 1);
  const entry = n <= PENALTY.lines.length
    ? PENALTY.lines[n - 1]
    : { line: PENALTY.later[(n - PENALTY.lines.length - 1) % PENALTY.later.length], segue: 'Forty-five seconds.' };
  return { line: entry.line.replaceAll('{visits}', String(n)), segue: entry.segue };
}

// Decay from the chapter's position: 0 = first chapter (full polish),
// 1 = last chapter (cardboard and crayon).
export function chapterDecay(index, story = STORY) {
  const chapter = story[index];
  if (Number.isFinite(chapter?.decay)) return Math.max(0, Math.min(1, chapter.decay));
  return story.length < 2 ? 0 : index / (story.length - 1);
}

export function chapterIndex(id, story = STORY) {
  return story.findIndex(chapter => chapter.id === id);
}

// A chapter is unlocked when every chapter before it is completed.
export function isUnlocked(index, completed, story = STORY) {
  for (let i = 0; i < index; i++) if (!completed[story[i].id]) return false;
  return true;
}
