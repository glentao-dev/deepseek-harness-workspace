function propertyBag(value) {
    return value !== null && typeof value === 'object'
        ? value
        : undefined;
}
function failureMessage(failure) {
    const message = propertyBag(failure)?.message;
    return message ? String(message) : String(failure);
}
/**
 * Minimal DVR text assembler over the public DSH StreamChunk contract.
 *
 * Current DSH failures arrive inside the terminal finish reason. The two
 * standalone terminal shapes remain explicit compatibility input for released
 * historical/partial adapters. Runtime shape checks stay in place because JS
 * callers may still provide malformed chunks.
 */
export function createChunkAssembler() {
    const parts = new Map();
    const order = [];
    let finishKind;
    let terminalFailureKind;
    let failure;
    const pushUnknown = (value) => {
        const chunk = propertyBag(value);
        if (chunk === undefined || typeof chunk.type !== 'string')
            return;
        switch (chunk.type) {
            case 'block-start': {
                if (!parts.has(chunk.index)) {
                    order.push(chunk.index);
                    parts.set(chunk.index, { type: chunk.blockType, text: '' });
                }
                break;
            }
            case 'text-delta': {
                const part = parts.get(chunk.index);
                if (part !== undefined) {
                    if (typeof part.type === 'string' && part.type !== 'text') {
                        throw new Error('vision stream block type mismatch');
                    }
                    part.text += (chunk.text ?? '');
                }
                break;
            }
            case 'reasoning-delta':
            case 'tool-call-delta':
            case 'usage':
                break;
            case 'block-end': {
                const part = parts.get(chunk.index);
                const block = propertyBag(chunk.block);
                if (part !== undefined && typeof part.type === 'string' && typeof block?.type === 'string'
                    && part.type !== block.type) {
                    throw new Error('vision stream block type mismatch');
                }
                if (part !== undefined && typeof block?.text === 'string') {
                    part.text = block.text;
                }
                break;
            }
            case 'finish': {
                const reason = propertyBag(chunk.reason);
                if (reason !== undefined
                    && (reason.kind === 'error' || reason.kind === 'aborted')) {
                    terminalFailureKind = reason.kind;
                    failure = reason.failure;
                }
                finishKind =
                    reason !== undefined && reason.kind
                        ? String(reason.kind)
                        : 'stop';
                break;
            }
            case 'error':
            case 'aborted':
                terminalFailureKind = chunk.type;
                failure = chunk.failure;
                break;
            default:
                break;
        }
    };
    const visibleText = () => order
        .map((index) => parts.get(index))
        .filter((part) => part !== undefined && part.type === 'text')
        .map((part) => part.text)
        .join('');
    return {
        visibleText,
        push(chunk) {
            pushUnknown(chunk);
        },
        finish() {
            if (failure) {
                const error = new Error(failureMessage(failure));
                const code = propertyBag(failure)?.code;
                // Preserve the Host's machine-readable failure, not just prose.
                // The field is optional for historical or malformed adapters.
                throw typeof code === 'string' ? Object.assign(error, { code }) : error;
            }
            if (terminalFailureKind !== undefined) {
                throw new Error(`vision call finished with "${terminalFailureKind}"`);
            }
            if (finishKind === undefined) {
                throw new Error('vision stream ended without terminal finish');
            }
            if (finishKind !== 'stop' && finishKind !== 'max-tokens') {
                throw new Error(`vision call finished with "${finishKind}"`);
            }
            return visibleText().trim();
        },
    };
}
const _officialFailureAuthority = undefined;
void _officialFailureAuthority;
