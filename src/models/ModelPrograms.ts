export const modelPrograms = {
	ants: `patch Ground:
    def setup():
        chemical = 0
        food = 0
        nest = False
        nestScent = 0
        foodSource = 0
        color = "black"
        value = 0

        # Hniezdo je v strede sveta.
        centerX = patchWidth / 2
        centerY = patchHeight / 2

        nestRadius = 5
        foodRadius = 5

        distanceFromNest = distance_to(centerX, centerY)

        if distanceFromNest < nestRadius:
            nest = True

        # Čím bližšie je políčko k hniezdu, tým vyššiu má hodnotu nestScent.
        nestScent = patchWidth + patchHeight - distanceFromNest

        # Polohy troch zdrojov potravy závisia od rozmerov sveta.
        if distance_to(patchWidth * 0.65, patchHeight * 0.5) < foodRadius:
            foodSource = 1

        if distance_to(patchWidth * 0.28, patchHeight * 0.75) < foodRadius:
            foodSource = 2

        if distance_to(patchWidth * 0.18, patchHeight * 0.25) < foodRadius:
            foodSource = 3

        if foodSource > 0:
            food = 1

        recolor()

    def recolor():
        # Hniezdo je fialové, potrava modrá a feromónová stopa zelená.
        if nest:
            color = "violet"
            value = 1
        elif food > 0:
            value = food

            if foodSource == 1:
                color = "cyan"
            elif foodSource == 2:
                color = "sky"
            else:
                color = "blue"
        else:
            color = "green"
            value = chemical

agent Ant:
    def setup():
        x = 450
        y = 300
        direction = random(360)
        carrying = False

    def uphill_chemical():
        # Mravec porovná intenzitu stopy vpredu, vpravo a vľavo.
        ahead = patch_value_at_angle("chemical", 0)
        right = patch_value_at_angle("chemical", 45)
        left = patch_value_at_angle("chemical", -45)

        if right > ahead or left > ahead:
            if right > left:
                turn(45)
            else:
                turn(-45)

    def uphill_nest_scent():
        # Vyššia hodnota nestScent nasmeruje mravca bližšie k hniezdu.
        ahead = patch_value_at_angle("nestScent", 0)
        right = patch_value_at_angle("nestScent", 45)
        left = patch_value_at_angle("nestScent", -45)

        if right > ahead or left > ahead:
            if right > left:
                turn(45)
            else:
                turn(-45)

    def look_for_food():
        foodHere = patch_value("food")

        # Ak je na políčku potrava, mravec z nej odoberie časť a otočí sa.
        if foodHere > 0:
            foodHere = foodHere - 0.2

            if foodHere < 0:
                foodHere = 0

            set_patch_value("food", foodHere)
            carrying = True
            turn(180)
            return

        chemicalHere = patch_value("chemical")

        # Ak na políčku nie je potrava a mravec zacíti feromónovú stopu, nasleduje ju.
        if chemicalHere >= 0.01:
            uphill_chemical()

    def return_to_nest():
        # Po príchode do hniezda mravec odovzdá potravu.
        if patch_value("nest"):
            carrying = False
            turn(180)
            return

        # Cestou do hniezda mravec zanecháva stopu na aktuálnom políčku.
        chemicalHere = patch_value("chemical")
        chemicalHere = chemicalHere + 0.2

        if chemicalHere > 1:
            chemicalHere = 1

        set_patch_value("chemical", chemicalHere)
        uphill_nest_scent()

    def wiggle():
        turn(random(-45, 46))

    def move():
        if carrying:
            return_to_nest()
        else:
            look_for_food()

        wiggle()

        if can_move(8):
            move_forward(8)
        else:
            turn(180)

ants = create(Ant, 500)

def go():
    ask(ants, move())

    # Stopa sa rozptýli do prostredia a čiastočne odparí.
    diffuse("chemical", 0.15)
    evaporate("chemical", 0.02)

    ask(Ground, recolor())

`,

	fire: `density = 65

patch Forest:
    def setup():
        # Políčko môže byť prázdne, so stromom alebo horiace.
        state = "empty"
        burningNeighbors = 0
        color = "black"
        value = 1

        # Hustota určuje pravdepodobnosť, že na políčku bude strom.
        if random(100) < density:
            state = "tree"

        if patchX == 0:
            state = "burning"

        recolor()

    def count_burning_neighbors():
        # Počítame susedov stromu.
        burningNeighbors = count_neighbors4("state", "burning")

    def update():
        # Strom sa zapáli, ak horí aspoň jeden sused.
        if state == "tree":
            if burningNeighbors > 0:
                state = "burning"
        # Horiace políčko vyhorí.
        elif state == "burning":
            state = "empty"

        recolor()

    def recolor():
        if state == "tree":
            color = "green"
        elif state == "burning":
            color = "red"
        else:
            color = "black"

        value = 1

def go():
    # Políčka spočítajú svojich susedov.
    ask(Forest, count_burning_neighbors())
    # Políčka zmenia svoj stav. 
    ask(Forest, update())
`,

	slime: `patch Ground:
    def setup():
        chemical = 0
        color = "green"
        value = 0

    def recolor():
        color = "green"
        value = chemical / 5

        if value > 1:
            value = 1

agent SlimeCell:
    def setup():
        # Agenti začínajú na náhodných miestach a v náhodných smeroch.
        x = random(900)
        y = random(600)
        direction = random(360)

    def deposit_chemical():
        # Agenti za sebou zanechávajú na políčkach chemickú stopu. 
        chemicalHere = patch_value("chemical")
        chemicalHere = chemicalHere + 2
        set_patch_value("chemical", chemicalHere)

    def follow_chemical():
        # Agent zistí hodnotu chemikálie na políčku. 
        chemicalHere = patch_value("chemical")

        # Pri slabej stope agent okolité políčka neporovnáva.
        if chemicalHere < 0.5:
            return

        ahead = patch_value_at_angle("chemical", 0)
        right = patch_value_at_angle("chemical", 45)
        left = patch_value_at_angle("chemical", -45)

        if right > ahead or left > ahead:
            if right > left:
                turn(45)
            else:
                turn(-45)

    def wiggle():
        turn(random(-40, 40 + 1))

    def move():
        # Agent si nastaví smer podľa stopy a mierne sa náhodne pootočí.
        follow_chemical()
        wiggle()

        if can_move(4):
            move_forward(4)
        else:
            turn(180)

        deposit_chemical()

cells = create(SlimeCell, 400)

def go():
    ask(cells, move())

    # Látka sa rozptýli a časť sa odparí.
    diffuse("chemical", 1)
    evaporate("chemical", 0.1)

    ask(Ground, recolor())`,

	life: `density = 35

patch Cell:
    def setup():
        # Hustota určuje pravdepodobnosť, že bunka bude na začiatku živá.
        alive = random(100) < density
        liveNeighbors = 0
        value = 1
        recolor()

    def count_live_neighbors():
        # Spočíta živých susedov.
        liveNeighbors = count_neighbors("alive", True)

    def update():
        # Pri troch živých susedoch bude bunka živá.
        # Pri dvoch si ponechá stav, inak bude mŕtva.
        if liveNeighbors == 3:
            alive = True
        elif liveNeighbors != 2:
            alive = False

        recolor()

    def recolor():
        if alive:
            color = "green"
        else:
            color = "black"

        value = 1

def go():
    # Políčka spočítajú svojich susedov.
    ask(Cell, count_live_neighbors())
    # Políčka zmenia svoj stav. 
    ask(Cell, update())`,
} as const;

export type ModelName =
	keyof typeof modelPrograms;