import "./style.css";
import { PixiVisualizer } from "./visualizer/PixiVisualizer";
import { undo, redo, undoDepth, redoDepth } from "@codemirror/commands";
import { EditorView, keymap } from "@codemirror/view";
import { EditorSelection, EditorState, Prec } from "@codemirror/state";
import { indentUnit } from "@codemirror/language";
import { editorLanguage, editorHighlighting } from "./language/editorLanguage.ts";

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

import { basicSetup } from "codemirror";

const width = 900;
const height = 600;


const container =
	document.querySelector<HTMLDivElement>(
		"#simulationContainer"
	)!;

const codePanel = document.querySelector<HTMLDivElement>("#codePanel")!;
const fullscreenCodeButton =
	document.querySelector<HTMLButtonElement>("#fullscreenCodeButton")!;

let pagePositionBeforeFullscreen: { x: number; y: number } | null = null;

fullscreenCodeButton.onclick = async () => {
	try {
		if (document.fullscreenElement === codePanel) {
			await document.exitFullscreen();
		} else {
			pagePositionBeforeFullscreen = {
				x: window.scrollX,
				y: window.scrollY,
			};
			await codePanel.requestFullscreen();
		}
	} catch (error) {
		if (document.fullscreenElement !== codePanel) {
			pagePositionBeforeFullscreen = null;
		}
		console.error("Nepodarilo sa prepnúť režim celej obrazovky.", error);
	}
};

document.addEventListener("fullscreenchange", () => {
	const isFullscreen = document.fullscreenElement === codePanel;
	const label = isFullscreen ? "Ukončiť celú obrazovku" : "Na celú obrazovku";

	fullscreenCodeButton.title = label;
	fullscreenCodeButton.setAttribute("aria-label", label);

	if (!isFullscreen && pagePositionBeforeFullscreen !== null) {
		const { x, y } = pagePositionBeforeFullscreen;
		pagePositionBeforeFullscreen = null;

		requestAnimationFrame(() => {
			window.scrollTo({ left: x, top: y, behavior: "instant" });
		});
	}
});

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

function insertIndentedNewline(view: EditorView): boolean {
    view.dispatch(view.state.changeByRange(range => {
        const line = view.state.doc.lineAt(range.from);
        const beforeCursor = line.text.slice(0, range.from - line.from);
        const indentation = beforeCursor.match(/^ */)?.[0] ?? "";
        const extraIndent = beforeCursor.trimEnd().endsWith(":") ? "    " : "";
        const insert = "\n" + indentation + extraIndent;

        return {
            changes: { from: range.from, to: range.to, insert },
            range: EditorSelection.cursor(range.from + insert.length),
        };
    }), { scrollIntoView: true, userEvent: "input" });

    return true;
}

const editorExtensions = [
    basicSetup,
	editorLanguage,
	editorHighlighting,
	indentUnit.of("    "),
	Prec.high(keymap.of([
		{ key: "Enter", run: insertIndentedNewline },
		{
			key: "Tab",
			run: view => {
				view.dispatch(view.state.replaceSelection("    "), {
					scrollIntoView: true,
					userEvent: "input",
				});
				return true;
			},
		},
	])),
    EditorView.theme({
		"&": {
			height: "420px",
			backgroundColor: "#ffffff",
			color: "#1f2937",
		},
		".cm-scroller": {
			overflow: "auto",
		},
		".cm-gutters": {
			backgroundColor: "#f3f4f6",
			color: "#475569",
			borderRight: "1px solid #d1d5db",
		},
		".cm-activeLine": {
			backgroundColor: "transparent",
		},
		".cm-activeLineGutter": {
			backgroundColor: "#eaf2ff",
		},
	}, { dark: false }),
    EditorView.updateListener.of(({ state }) => {
        updateCodeMirrorHistoryButtons(state);
    }),
];



function updateCodeMirrorHistoryButtons(state: EditorState): void {
    undoCodeButton.disabled = undoDepth(state) === 0;
    redoCodeButton.disabled = redoDepth(state) === 0;
}

let selectedModel: ModelName = "ants";


const visualizer =
	new PixiVisualizer();

await visualizer.initialize(
	container,
	width,
	height
);


const defaultSource =
	modelPrograms.ants;

const editorView = new EditorView({
    doc: defaultSource,
    parent: document.querySelector<HTMLDivElement>("#codeMirrorHost")!,
    extensions: editorExtensions,
});

function setEditorCode(source: string): void {
    editorView.dispatch({
        changes: {
            from: 0,
            to: editorView.state.doc.length,
            insert: source,
        },
        selection: { anchor: 0 },
        scrollIntoView: true,
    });
}

let parser =
	new Parser(editorView.state.doc.toString());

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
				editorView.state.doc.toString()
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

	editorView.setState(EditorState.create({
		doc: modelPrograms[modelName],
		extensions: editorExtensions,
	}));
	updateCodeMirrorHistoryButtons(editorView.state);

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
    loadProgram();
};


undoCodeButton.onclick = () => {
    undo(editorView);
    editorView.focus();
};

redoCodeButton.onclick = () => {
    redo(editorView);
    editorView.focus();
};

updateCodeMirrorHistoryButtons(editorView.state);


resetCodeButton.onclick = () => {
    setEditorCode(modelPrograms[selectedModel]);
    editorView.focus();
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