/**
 * Smart Productivity Toolkit - Safe Mathematical Expression Parser & Evaluator
 * Uses a custom Tokenizer + Shunting-Yard + RPN Evaluator (Zero eval() / Function()).
 */
window.SPT = window.SPT || {};

window.SPT.CalcEngine = (() => {
  'use strict';

  const FUNCTIONS = new Set([
    'sqrt', 'cbrt', 'sq', 'inv', 'abs',
    'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
    'log', 'ln', 'exp', 'fact'
  ]);

  const CONSTANTS = {
    pi: Math.PI,
    'π': Math.PI,
    e: Math.E
  };

  function factorial(n) {
    if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) {
      throw new Error('Factorial requires a non-negative integer');
    }
    if (n > 170) throw new Error('Result exceeds maximum number range');
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }

  function tokenize(expr) {
    const input = String(expr || '')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/π/g, 'pi')
      .trim();

    if (!input) throw new Error('Empty expression');

    const tokens = [];
    let i = 0;

    while (i < input.length) {
      const ch = input[i];

      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // Number literal (including scientific notation like 1.5e-4 or 2e+3)
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        let dotCount = 0;
        while (i < input.length && /[0-9.]/.test(input[i])) {
          if (input[i] === '.') dotCount++;
          if (dotCount > 1) throw new Error('Invalid number format');
          numStr += input[i++];
        }
        if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
          const next = input[i + 1];
          if (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(input[i + 2]))) {
            numStr += input[i++];
            if (input[i] === '+' || input[i] === '-') numStr += input[i++];
            while (i < input.length && /[0-9]/.test(input[i])) {
              numStr += input[i++];
            }
          }
        }
        const num = Number(numStr);
        if (Number.isNaN(num)) throw new Error(`Invalid number: ${numStr}`);
        tokens.push({ type: 'number', value: num });
        continue;
      }

      // Identifiers (functions, constants, mod)
      if (/[a-zA-Z]/.test(ch)) {
        let ident = '';
        while (i < input.length && /[a-zA-Z]/.test(input[i])) {
          ident += input[i++];
        }
        const lower = ident.toLowerCase();
        if (lower === 'mod') {
          tokens.push({ type: 'op', value: 'mod' });
        } else if (Object.prototype.hasOwnProperty.call(CONSTANTS, lower)) {
          tokens.push({ type: 'number', value: CONSTANTS[lower] });
        } else if (FUNCTIONS.has(lower)) {
          tokens.push({ type: 'func', value: lower });
        } else {
          throw new Error(`Unknown identifier: ${ident}`);
        }
        continue;
      }

      if (ch === '(' || ch === ')') {
        tokens.push({ type: 'paren', value: ch });
        i++;
        continue;
      }

      if (ch === '!' || ch === '%') {
        tokens.push({ type: 'postfix', value: ch });
        i++;
        continue;
      }

      if ('+-*/^'.includes(ch)) {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }

      throw new Error(`Unexpected character: ${ch}`);
    }

    // Insert implicit multiplication where appropriate: e.g. 2(3), (2)(3), 2pi, 2sin(x), )2
    const expanded = [];
    for (let j = 0; j < tokens.length; j++) {
      const curr = tokens[j];
      if (j > 0) {
        const prev = tokens[j - 1];
        const prevIsVal =
          prev.type === 'number' ||
          (prev.type === 'paren' && prev.value === ')') ||
          prev.type === 'postfix';
        const currStartsVal =
          curr.type === 'number' ||
          curr.type === 'func' ||
          (curr.type === 'paren' && curr.value === '(');
        if (prevIsVal && currStartsVal) {
          expanded.push({ type: 'op', value: '*' });
        }
      }
      expanded.push(curr);
    }

    return expanded;
  }

  const PRECEDENCE = {
    '+': 1,
    '-': 1,
    '*': 2,
    '/': 2,
    'mod': 2,
    'u-': 3,
    'u+': 3,
    '^': 4
  };

  const RIGHT_ASSOC = new Set(['^', 'u-', 'u+']);

  function toRPN(tokens) {
    const output = [];
    const stack = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];

      if (tok.type === 'number') {
        output.push(tok);
      } else if (tok.type === 'func') {
        stack.push(tok);
      } else if (tok.type === 'postfix') {
        output.push(tok);
      } else if (tok.type === 'op') {
        let op = tok.value;
        const prev = i > 0 ? tokens[i - 1] : null;
        const isUnaryContext =
          !prev ||
          prev.type === 'op' ||
          prev.type === 'func' ||
          (prev.type === 'paren' && prev.value === '(');

        if (isUnaryContext && (op === '-' || op === '+')) {
          op = op === '-' ? 'u-' : 'u+';
          // Prefix unary operators only bind to the operand after them; never pop prior binary ops
          stack.push({ type: 'op', value: op });
          continue;
        }

        while (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === 'func') {
            output.push(stack.pop());
          } else if (top.type === 'op') {
            const pTop = PRECEDENCE[top.value];
            const pCur = PRECEDENCE[op];
            if ((RIGHT_ASSOC.has(op) && pCur < pTop) || (!RIGHT_ASSOC.has(op) && pCur <= pTop)) {
              output.push(stack.pop());
            } else {
              break;
            }
          } else {
            break;
          }
        }
        stack.push({ type: 'op', value: op });
      } else if (tok.type === 'paren' && tok.value === '(') {
        stack.push(tok);
      } else if (tok.type === 'paren' && tok.value === ')') {
        let foundLeft = false;
        while (stack.length > 0) {
          const top = stack.pop();
          if (top.type === 'paren' && top.value === '(') {
            foundLeft = true;
            break;
          }
          output.push(top);
        }
        if (!foundLeft) throw new Error('Mismatched parentheses');
        if (stack.length > 0 && stack[stack.length - 1].type === 'func') {
          output.push(stack.pop());
        }
      }
    }

    while (stack.length > 0) {
      const top = stack.pop();
      if (top.type === 'paren') throw new Error('Mismatched parentheses');
      output.push(top);
    }

    return output;
  }

  function evalRPN(rpn, angleMode = 'DEG') {
    const stack = [];
    const toRad = (v) => (angleMode === 'DEG' ? (v * Math.PI) / 180 : v);
    const fromRad = (v) => (angleMode === 'DEG' ? (v * 180) / Math.PI : v);

    for (const tok of rpn) {
      if (tok.type === 'number') {
        stack.push({ val: tok.value, isPct: false });
      } else if (tok.type === 'postfix') {
        if (stack.length < 1) throw new Error('Invalid expression');
        const a = stack.pop();
        if (tok.value === '!') stack.push({ val: factorial(a.val), isPct: false });
        else if (tok.value === '%') stack.push({ val: a.val / 100, isPct: true, rawPct: a.val });
      } else if (tok.type === 'op') {
        if (tok.value === 'u-' || tok.value === 'u+') {
          if (stack.length < 1) throw new Error('Invalid unary expression');
          const a = stack.pop();
          stack.push({ val: tok.value === 'u-' ? -a.val : a.val, isPct: a.isPct, rawPct: a.rawPct !== undefined ? -a.rawPct : undefined });
        } else {
          if (stack.length < 2) throw new Error('Invalid binary expression');
          const b = stack.pop();
          const a = stack.pop();
          switch (tok.value) {
            case '+': {
              const addVal = b.isPct ? (a.val * b.rawPct) / 100 : b.val;
              stack.push({ val: a.val + addVal, isPct: false });
              break;
            }
            case '-': {
              const subVal = b.isPct ? (a.val * b.rawPct) / 100 : b.val;
              stack.push({ val: a.val - subVal, isPct: false });
              break;
            }
            case '*': stack.push({ val: a.val * b.val, isPct: false }); break;
            case '/':
              if (b.val === 0) throw new Error('Division by zero');
              stack.push({ val: a.val / b.val, isPct: false });
              break;
            case 'mod':
              if (b.val === 0) throw new Error('Modulo by zero');
              stack.push({ val: a.val % b.val, isPct: false });
              break;
            case '^': stack.push({ val: Math.pow(a.val, b.val), isPct: false }); break;
            default: throw new Error(`Unknown operator: ${tok.value}`);
          }
        }
      } else if (tok.type === 'func') {
        if (stack.length < 1) throw new Error(`Missing argument for ${tok.value}`);
        const a = stack.pop().val;
        let res;
        switch (tok.value) {
          case 'sqrt':
            if (a < 0) throw new Error('Square root of negative number');
            res = Math.sqrt(a);
            break;
          case 'cbrt': res = Math.cbrt(a); break;
          case 'sq': res = a * a; break;
          case 'inv':
            if (a === 0) throw new Error('Division by zero');
            res = 1 / a;
            break;
          case 'abs': res = Math.abs(a); break;
          case 'sin': res = Math.sin(toRad(a)); break;
          case 'cos': res = Math.cos(toRad(a)); break;
          case 'tan': {
            const r = toRad(a);
            if (Math.abs(Math.cos(r)) < 1e-15) throw new Error('Tangent undefined');
            res = Math.tan(r);
            break;
          }
          case 'asin':
            if (a < -1 || a > 1) throw new Error('asin domain error [-1, 1]');
            res = fromRad(Math.asin(a));
            break;
          case 'acos':
            if (a < -1 || a > 1) throw new Error('acos domain error [-1, 1]');
            res = fromRad(Math.acos(a));
            break;
          case 'atan': res = fromRad(Math.atan(a)); break;
          case 'log':
            if (a <= 0) throw new Error('Logarithm domain error (> 0)');
            res = Math.log10(a);
            break;
          case 'ln':
            if (a <= 0) throw new Error('Natural log domain error (> 0)');
            res = Math.log(a);
            break;
          case 'exp': res = Math.exp(a); break;
          case 'fact': res = factorial(a); break;
          default: throw new Error(`Unknown function: ${tok.value}`);
        }
        stack.push({ val: res, isPct: false });
      }
    }

    if (stack.length !== 1) throw new Error('Invalid expression');
    const finalVal = stack[0].val;
    if (!Number.isFinite(finalVal)) throw new Error('Result is undefined or infinite');
    return finalVal;
  }

  function formatResult(num, precision = 10) {
    if (!Number.isFinite(num)) return 'Error';
    if (Math.abs(num) < 1e-14) return '0';
    // Round to avoid IEEE 754 representation artifacts like 0.30000000000000004
    const p = Math.max(2, Math.min(14, Number(precision) || 10));
    const rounded = Number(num.toPrecision(p));
    if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-7)) {
      return rounded.toExponential(Math.min(6, p - 1));
    }
    return String(rounded);
  }

  function autoCloseParens(expr) {
    let open = 0;
    for (const ch of String(expr || '')) {
      if (ch === '(') open++;
      else if (ch === ')') open--;
    }
    return open > 0 ? `${expr}${')'.repeat(open)}` : expr;
  }

  function evaluate(expression, { angleMode = 'DEG', precision = 10, autoClose = false } = {}) {
    const normalizedExpr = autoClose ? autoCloseParens(expression) : expression;
    const tokens = tokenize(normalizedExpr);
    const rpn = toRPN(tokens);
    const value = evalRPN(rpn, angleMode);
    return {
      value,
      formatted: formatResult(value, precision)
    };
  }

  return {
    evaluate,
    formatResult
  };
})();
