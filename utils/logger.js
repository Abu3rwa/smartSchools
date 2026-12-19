const colors = {
    reset: "\x1b[0m",
    bright: "\x1b[1m",
    dim: "\x1b[2m",
    underscore: "\x1b[4m",
    blink: "\x1b[5m",
    reverse: "\x1b[7m",
    hidden: "\x1b[8m",

    fg: {
        black: "\x1b[30m",
        red: "\x1b[31m",
        green: "\x1b[32m",
        yellow: "\x1b[33m",
        blue: "\x1b[34m",
        magenta: "\x1b[35m",
        cyan: "\x1b[36m",
        white: "\x1b[37m",
        crimson: "\x1b[38m"
    }
};

const timestamp = () => {
    const now = new Date();
    const time = now.toTimeString().split(' ')[0];
    const date = now.toISOString().split('T')[0];
    return `${colors.dim}${date} ${time}${colors.reset}`;
};

// Error objects have no enumerable fields, so JSON.stringify turns them into
// {}. Keep their name, message, code and stack instead.
const serializeErrors = (_key, value) => {
    if (value instanceof Error) {
        return {
            name: value.name,
            message: value.message,
            ...(value.code !== undefined && { code: value.code }),
            ...(value.statusCode !== undefined && { statusCode: value.statusCode }),
            stack: value.stack
        };
    }
    return value;
};

// Callers pass either one meta value or several (logger.error('x', a, b)).
const collectMeta = (rest) => {
    if (rest.length === 0) return undefined;
    return rest.length === 1 ? rest[0] : rest;
};

const formatMeta = (meta) => {
    if (meta === undefined) return '';
    try {
        if (typeof meta === 'object' && meta !== null) {
            return `\n${colors.dim}${JSON.stringify(meta, serializeErrors, 2)}${colors.reset}`;
        }
        return ` ${colors.dim}(${meta})${colors.reset}`;
    } catch (e) {
        return ` [Meta Error: ${e.message}]`;
    }
};

const logger = {
    error(msg, ...rest) {
        const meta = collectMeta(rest);
        console.error(
            `${timestamp()} ${colors.fg.red}${colors.bright}[ERROR]${colors.reset} ${colors.bright}${msg}${colors.reset}${formatMeta(meta)}`
        );
    },
    info(msg, ...rest) {
        const meta = collectMeta(rest);
        console.log(
            `${timestamp()} ${colors.fg.cyan}${colors.bright}[INFO] ${colors.reset} ${msg}${formatMeta(meta)}`
        );
    },
    warn(msg, ...rest) {
        const meta = collectMeta(rest);
        console.warn(
            `${timestamp()} ${colors.fg.yellow}${colors.bright}[WARN] ${colors.reset} ${colors.fg.yellow}${msg}${colors.reset}${formatMeta(meta)}`
        );
    },
    success(msg, ...rest) {
        const meta = collectMeta(rest);
        console.log(
            `${timestamp()} ${colors.fg.green}${colors.bright}[DONE] ${colors.reset} ${colors.fg.green}${msg}${colors.reset}${formatMeta(meta)}`
        );
    }
};

export default logger;
