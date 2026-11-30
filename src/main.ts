import "./style.css";
import { PixiVisualizer } from "./visualizer/PixiVisualizer";

import type {
	MainToWorkerMessage,
	WorkerToMainMessage,
} from "./shared/SimulationMessages";

import type {
	SimulationSnapshot,
} from "./shared/SimulationSnapshot";

import { Parser } from "./language/Parser.ts";
import { Interpreter } from "./language/Interpreter.ts";

import {
	modelPrograms,
	type ModelName,
} from "./models/ModelPrograms.ts";


const width = 900;
const height = 600;


const container =
	document.querySelector<HTMLDivElement>(
		"#simulationContainer"
	)!;

const codeEditor =
	document.querySelector<HTMLTextAreaElement>(
		"#codeEditor"
	)!;

const undoCodeButton =
	document.querySelector<HTMLButtonElement>(
		"#undoCodeButton"
	)!;

const redoCodeButton =
	document.querySelector<HTMLButtonElement>(
		"#redoCodeButton"
	)!;

const resetCodeButton =
	document.querySelector<HTMLButtonElement>(
		"#resetCodeButton"
	)!;

const loadProgramButton =
	document.querySelector<HTMLButtonElement>(
		"#loadProgramButton"
	)!;

const languageMessage =
	document.querySelector<HTMLSpanElement>(
		"#languageMessage"
	)!;

const modelButtons =
	document.querySelectorAll<HTMLButtonElement>(
		".model-button"
	);


let selectedModel: ModelName = "ants";


interface CodeHistoryEntry {
	value: string;
	selectionStart: number;
	selectionEnd: number;
	scrollTop: number;
}


let codeHistory: CodeHistoryEntry[] = [];
let codeHistoryIndex = -1;

let historyTimeout: number | null = null;


function createHistoryEntry(
	value: string
): CodeHistoryEntry {
	return {
		value,
		selectionStart:
			codeEditor.selectionStart,
		selectionEnd:
			codeEditor.selectionEnd,
		scrollTop:
			codeEditor.scrollTop,
	};
}


function updateHistoryButtons(): void {
	undoCodeButton.disabled =
		codeHistoryIndex <= 0;

	redoCodeButton.disabled =
		codeHistoryIndex >=
		codeHistory.length - 1;
}


function addCodeHistory(
	value: string
): void {
	const entry =
		createHistoryEntry(value);

	const currentEntry =
		codeHistory[codeHistoryIndex];

	if (
		currentEntry !== undefined &&
		currentEntry.value === value
	) {
		codeHistory[codeHistoryIndex] =
			entry;

		updateHistoryButtons();
		return;
	}

	codeHistory =
		codeHistory.slice(
			0,
			codeHistoryIndex + 1
		);

	codeHistory.push(entry);
	codeHistoryIndex++;

	updateHistoryButtons();
}


function saveCodeHistory(): void {
	if (historyTimeout !== null) {
		return;
	}

	historyTimeout = window.setTimeout(
		() => {
			addCodeHistory(
				codeEditor.value
			);

			historyTimeout = null;
		},
		200
	);
}


function cancelHistoryTimeout(): void {
	if (historyTimeout === null) {
		return;
	}

	window.clearTimeout(historyTimeout);
	historyTimeout = null;
}


function resetCodeHistory(
	value: string
): void {
	cancelHistoryTimeout();

	codeHistory = [
		createHistoryEntry(value),
	];

	codeHistoryIndex = 0;

	updateHistoryButtons();
}


function restoreHistoryValue(): void {
	const entry =
		codeHistory[codeHistoryIndex];

	if (entry === undefined) {
		return;
	}

	codeEditor.value =
		entry.value;

	codeEditor.focus({
		preventScroll: true,
	});

	codeEditor.setSelectionRange(
		entry.selectionStart,
		entry.selectionEnd
	);

	codeEditor.scrollTop =
		entry.scrollTop;

	updateHistoryButtons();
}


function undoCode(): void {
	cancelHistoryTimeout();

	addCodeHistory(
		codeEditor.value
	);

	if (codeHistoryIndex <= 0) {
		return;
	}

	codeHistoryIndex--;
	restoreHistoryValue();
}


function redoCode(): void {
	cancelHistoryTimeout();

	if (
		codeHistoryIndex >=
		codeHistory.length - 1
	) {
		return;
	}

	codeHistoryIndex++;
	restoreHistoryValue();
}


codeEditor.addEventListener(
	"keydown",
	(event: KeyboardEvent) => {
		if (event.key === "Tab") {
			event.preventDefault();

			const selectionStart =
				codeEditor.selectionStart;

			const selectionEnd =
				codeEditor.selectionEnd;

			codeEditor.setRangeText(
				"    ",
				selectionStart,
				selectionEnd,
				"end"
			);

			saveCodeHistory();
			return;
		}

		if (event.key === "Enter") {
			event.preventDefault();

			const selectionStart =
				codeEditor.selectionStart;

			const selectionEnd =
				codeEditor.selectionEnd;

			const textBeforeCursor =
				codeEditor.value.slice(
					0,
					selectionStart
				);

			const lineStart =
				textBeforeCursor.lastIndexOf(
					"\n"
				) + 1;

			const currentLine =
				textBeforeCursor.slice(
					lineStart
				);

			const indentationMatch =
				currentLine.match(/^ */);

			const indentation =
				indentationMatch?.[0] ?? "";

			const additionalIndentation =
				currentLine
					.trimEnd()
					.endsWith(":")
					? "    "
					: "";

			codeEditor.setRangeText(
				"\n" +
					indentation +
					additionalIndentation,
				selectionStart,
				selectionEnd,
				"end"
			);

			saveCodeHistory();
		}
	}
);


codeEditor.addEventListener(
	"input",
	() => {
		saveCodeHistory();
	}
);


const visualizer =
	new PixiVisualizer();

await visualizer.initialize(
	container,
	width,
	height
);


const defaultSource =
	modelPrograms.ants;

codeEditor.value =
	defaultSource;

codeEditor.setSelectionRange(0, 0);
codeEditor.scrollTop = 0;

resetCodeHistory(
	defaultSource
);


console.log("Parsovaný program:");
console.log(codeEditor.value);


let parser =
	new Parser(codeEditor.value);

let program =
	parser.parse();


console.log(
	"Vytvorené AST:",
	JSON.stringify(program, null, 2)
);


let interpreter =
	new Interpreter();

interpreter.run(program);


let languagePositions =
	interpreter.getAllAgentPositions();

let languageAgentColors =
	interpreter.getAllAgentColors();


let latestSnapshot:
	SimulationSnapshot | null = null;

let worldPatchWidth = 0;
let worldPatchHeight = 0;
let worldPatchCellSize = 0;

let languagePatchValues =
	new Float32Array(0);

let languagePatchColors =
	new Uint32Array(0);

let isRunning = false;
let lastStepTime = 0;

const stepInterval = 50;


function loadProgram(): void {
	try {
		const newParser =
			new Parser(
				codeEditor.value
			);

		const newProgram =
			newParser.parse();

		const newInterpreter =
			new Interpreter();

		newInterpreter.run(
			newProgram
		);

		if (
			worldPatchWidth === 0 ||
			worldPatchHeight === 0
		) {
			throw new Error(
				"Simulačný svet ešte nie je pripravený."
			);
		}

		newInterpreter.initializePatches(
			worldPatchWidth,
			worldPatchHeight,
			worldPatchCellSize
		);

		const newPositions =
			newInterpreter
				.getAllAgentPositions();

		const newAgentColors =
			newInterpreter
				.getAllAgentColors();

		const newPatchValues =
			newInterpreter
				.getPatchValues();

		const newPatchColors =
			newInterpreter
				.getPatchColors();

		parser = newParser;
		program = newProgram;
		interpreter = newInterpreter;

		languagePositions =
			newPositions;

		languageAgentColors =
			newAgentColors;

		languagePatchValues =
			newPatchValues;

		languagePatchColors =
			newPatchColors;

		if (latestSnapshot !== null) {
			latestSnapshot.agentCount =
				languagePositions.x.length;

			latestSnapshot.x =
				languagePositions.x;

			latestSnapshot.y =
				languagePositions.y;

			latestSnapshot.agentColors =
				languageAgentColors;

			latestSnapshot.patchValues =
				languagePatchValues;

			latestSnapshot.patchColors =
				languagePatchColors;
		}

		isRunning = false;

		languageMessage.textContent = "";
		languageMessage.className = "";
	} catch (error) {
		isRunning = false;

		if (error instanceof Error) {
			languageMessage.textContent =
				error.message;
		} else {
			languageMessage.textContent =
				"Pri načítaní programu vznikla chyba.";
		}

		languageMessage.className =
			"message-error";
	}
}


function selectModel(
	modelName: ModelName
): void {
	selectedModel = modelName;

	codeEditor.value =
		modelPrograms[modelName];

	codeEditor.setSelectionRange(0, 0);
	codeEditor.scrollTop = 0;

	resetCodeHistory(
		codeEditor.value
	);

	loadProgram();

	for (const button of modelButtons) {
		const isSelected =
			button.dataset.model ===
				modelName;

		button.classList.toggle(
			"active",
			isSelected
		);
	}
}


for (const button of modelButtons) {
	button.onclick = () => {
		const modelName =
			button.dataset.model;

		if (
			modelName !== "ants" &&
			modelName !== "fire" &&
			modelName !== "slime" &&
			modelName !== "life"
		) {
			return;
		}

		selectModel(modelName);
	};
}


for (const button of modelButtons) {
	if (
		button.dataset.model === "ants"
	) {
		button.classList.add(
			"active"
		);
	}
}


const worker = new Worker(
	new URL(
		"./simulation/simulation.worker.ts",
		import.meta.url
	),
	{
		type: "module",
	}
);


function sendToWorker(
	message: MainToWorkerMessage
): void {
	worker.postMessage(message);
}


worker.onmessage = (
	event: MessageEvent<WorkerToMainMessage>
) => {
	const message =
		event.data;

	if (message.type === "sharedBuffers") {
		worldPatchWidth =
			message.patchWidth;

		worldPatchHeight =
			message.patchHeight;

		worldPatchCellSize =
			message.patchCellSize;

		interpreter.initializePatches(
			worldPatchWidth,
			worldPatchHeight,
			worldPatchCellSize
		);

		languagePositions =
			interpreter
				.getAllAgentPositions();

		languageAgentColors =
			interpreter
				.getAllAgentColors();

		languagePatchValues =
			interpreter
				.getPatchValues();

		languagePatchColors =
			interpreter
				.getPatchColors();

		latestSnapshot = {
			agentCount:
				languagePositions.x.length,

			x:
				languagePositions.x,

			y:
				languagePositions.y,

			agentColors:
				languageAgentColors,

			patchWidth:
				worldPatchWidth,

			patchHeight:
				worldPatchHeight,

			patchCellSize:
				worldPatchCellSize,

			patchValues:
				languagePatchValues,

			patchColors:
				languagePatchColors,
		};
	}

	if (message.type === "frame") {
	}
};


function refreshLanguageData(): void {
	languagePositions =
		interpreter
			.getAllAgentPositions();

	languageAgentColors =
		interpreter
			.getAllAgentColors();

	languagePatchValues =
		interpreter
			.getPatchValues();

	languagePatchColors =
		interpreter
			.getPatchColors();

	if (latestSnapshot === null) {
		return;
	}

	latestSnapshot.agentCount =
		languagePositions.x.length;

	latestSnapshot.x =
		languagePositions.x;

	latestSnapshot.y =
		languagePositions.y;

	latestSnapshot.agentColors =
		languageAgentColors;

	latestSnapshot.patchValues =
		languagePatchValues;

	latestSnapshot.patchColors =
		languagePatchColors;
}


function renderLoop(
	currentTime: number
): void {
	if (
		isRunning &&
		currentTime - lastStepTime >=
			stepInterval
	) {
		try {
			interpreter.runFunction(
				"go"
			);

			refreshLanguageData();

			lastStepTime =
				currentTime;
		} catch (error) {
			isRunning = false;

			if (error instanceof Error) {
				languageMessage.textContent =
					error.message;
			} else {
				languageMessage.textContent =
					"Počas simulácie vznikla chyba.";
			}

			languageMessage.className =
				"message-error";
		}
	}

	if (latestSnapshot !== null) {
		visualizer.render(
			latestSnapshot
		);
	}

	requestAnimationFrame(
		renderLoop
	);
}


document.querySelector<HTMLButtonElement>(
	"#startButton"
)!.onclick = () => {
	if (
		worldPatchWidth === 0 ||
		worldPatchHeight === 0
	) {
		languageMessage.textContent =
			"Simulačný svet ešte nie je pripravený.";

		languageMessage.className =
			"message-error";

		return;
	}

	languageMessage.textContent = "";
	languageMessage.className = "";

	isRunning = true;
};


document.querySelector<HTMLButtonElement>(
	"#stopButton"
)!.onclick = () => {
	isRunning = false;
};


document.querySelector<HTMLButtonElement>(
	"#resetButton"
)!.onclick = () => {
	loadProgram();
};


loadProgramButton.onclick = () => {
	cancelHistoryTimeout();

	addCodeHistory(
		codeEditor.value
	);

	loadProgram();
};


undoCodeButton.onclick = () => {
	undoCode();
};


redoCodeButton.onclick = () => {
	redoCode();
};


resetCodeButton.onclick = () => {
	cancelHistoryTimeout();

	addCodeHistory(
		codeEditor.value
	);

	codeEditor.value =
		modelPrograms[selectedModel];

	codeEditor.setSelectionRange(0, 0);
	codeEditor.scrollTop = 0;

	addCodeHistory(
		codeEditor.value
	);

	codeEditor.focus({
		preventScroll: true,
	});
};


sendToWorker({
	type: "init",
	count:
		languagePositions.x.length,
	width,
	height,
});


requestAnimationFrame(
	renderLoop
);