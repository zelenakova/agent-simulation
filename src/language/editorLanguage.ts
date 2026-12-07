import {
    HighlightStyle,
    StreamLanguage,
    syntaxHighlighting,
} from "@codemirror/language";
import { Tag, tags } from "@lezer/highlight";

const keywords = new Set([
    "agent", "patch", "link", "def", "ask", "where",
    "if", "elif", "else", "while", "for", "in",
    "return", "break", "continue", "pass",
    "and", "or", "not",
]);

const builtInFunctions = new Set([
    "create", "move_forward", "turn", "can_move", "random",
    "patch_value", "set_patch_value", "patch_value_at_angle",
    "diffuse", "evaporate", "distance_to", "face",
    "count_neighbors4", "count_neighbors", "die",
]);

const builtInFunctionTag = Tag.define();
const userFunctionTag = Tag.define();

export const editorLanguage = StreamLanguage.define({
    tokenTable: {
        builtInFunction: builtInFunctionTag,
        userFunction: userFunctionTag,
    },

    startState() {
        return { expectTypeName: false };
    },

    token(stream, state) {
        if (stream.sol()) state.expectTypeName = false;
        if (stream.eatSpace()) return null;

        if (stream.peek() === "#") {
            stream.skipToEnd();
            return "comment";
        }

        if (stream.match(/"[^"]*"?/)) return "string";
        if (stream.match(/\d+(?:\.\d+)?/)) return null;

        const word = stream.match(/[A-Za-z_][A-Za-z_0-9]*/);

        if (Array.isArray(word)) {
            const name = word[0];

            if (state.expectTypeName) {
                state.expectTypeName = false;
                return "typeName";
            }

            if (keywords.has(name)) {
                if (name === "agent" || name === "patch" || name === "link") {
                    state.expectTypeName = true;
                }
                return "keyword";
            }
            if (name === "True" || name === "False") return "bool";

            if (/^[A-Z]/.test(name)) {
                return "typeName";
            }

            if (stream.match(/^\s*\(/, false)) {
                return builtInFunctions.has(name)
                    ? "builtInFunction"
                    : "userFunction";
            }

            return null;
        }

        stream.next();
        return null;
    },
});

export const editorHighlighting = syntaxHighlighting(HighlightStyle.define([
    { tag: tags.keyword, color: "#6b21a8" },
    { tag: tags.comment, color: "#475569" },
    { tag: tags.string, color: "#166534" },
    { tag: tags.bool, color: "#6b21a8" },
    { tag: builtInFunctionTag, color: "#1d4ed8" },
    { tag: userFunctionTag, color: "#0f766e" },
    { tag: tags.typeName, color: "#9a3412" },
]));