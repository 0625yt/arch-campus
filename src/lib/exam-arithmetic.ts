import {
  all,
  type BigNumber,
  type ConstantNode,
  create,
  type MathNode,
  type OperatorNode,
  type ParenthesisNode,
} from "mathjs";
import { z } from "zod";

const math = create(all, { number: "BigNumber", precision: 40 });
export const ArithmeticClaim = z.object({
  expression: z.string().min(1).max(160),
  expected: z.string().min(1).max(80),
  decimalPlaces: z.number().int().min(0).max(12).nullable().optional(),
});
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u;

/** No user code, symbols, functions, assignments or collections are evaluated. */
export function evaluateBoundedArithmetic(expression: string): string {
  if (expression.length > 160 || !/^[\d.eE+\-*/^()\s]+$/u.test(expression))
    throw new Error("허용된 산술식이 아니에요.");
  const tree = math.parse(expression);
  let nodes = 0;
  function visit(node: MathNode, depth: number): BigNumber {
    if (++nodes > 40 || depth > 12) throw new Error("검산 식이 너무 복잡해요.");
    let value: BigNumber;
    if (node.type === "ParenthesisNode") return visit((node as ParenthesisNode).content, depth + 1);
    if (node.type === "ConstantNode") {
      const raw = String((node as ConstantNode).value);
      if (!numeric.test(raw)) throw new Error("숫자 상수만 사용할 수 있어요.");
      value = math.bignumber(raw);
    } else if (node.type === "OperatorNode") {
      const op = node as OperatorNode;
      if (
        !["add", "subtract", "multiply", "divide", "pow", "unaryMinus", "unaryPlus"].includes(op.fn)
      )
        throw new Error("허용되지 않은 연산이에요.");
      const args = op.args.map((a) => visit(a, depth + 1));
      if (op.fn === "unaryMinus" && args.length === 1) value = math.unaryMinus(args[0]);
      else if (op.fn === "unaryPlus" && args.length === 1) value = args[0];
      else if (args.length !== 2) throw new Error("연산의 인자 수가 맞지 않아요.");
      else if (op.fn === "add") value = math.add(args[0], args[1]) as BigNumber;
      else if (op.fn === "subtract") value = math.subtract(args[0], args[1]) as BigNumber;
      else if (op.fn === "multiply") value = math.multiply(args[0], args[1]) as BigNumber;
      else if (op.fn === "divide") value = math.divide(args[0], args[1]) as BigNumber;
      else if (op.fn === "pow" && args[1].isInteger() && args[1].abs().lte(12))
        value = math.pow(args[0], args[1]) as BigNumber;
      else throw new Error("거듭제곱은 -12~12의 정수 지수만 확인해요.");
    } else throw new Error("변수·함수·코드·배열은 검산에 사용할 수 없어요.");
    if (!value.isFinite() || value.abs().gt("1e24") || (!value.isZero() && value.abs().lt("1e-24")))
      throw new Error("검산 가능한 수치 범위를 벗어났어요.");
    return value;
  }
  return visit(tree, 0).toString();
}
export function verifyArithmeticClaims(
  claims: Array<z.infer<typeof ArithmeticClaim>>,
  answer: string,
  questionText = "",
) {
  return claims.map((claim) => {
    if (!numeric.test(claim.expected.trim())) throw new Error("검산의 기대 값이 숫자가 아니에요.");
    let actual = math.bignumber(evaluateBoundedArithmetic(claim.expression));
    if (claim.decimalPlaces != null) {
      const words: Record<string, number> = {
        첫째: 1,
        둘째: 2,
        셋째: 3,
        넷째: 4,
        다섯째: 5,
        한: 1,
        두: 2,
        세: 3,
        네: 4,
      };
      const stated = questionText.match(
        /소수(?:점)?\s*(\d+|첫째|둘째|셋째|넷째|다섯째|한|두|세|네)\s*자리/u,
      );
      const places = stated ? (words[stated[1]] ?? Number(stated[1])) : null;
      if (places !== claim.decimalPlaces)
        throw new Error("문제에 명시되지 않은 반올림 자릿수를 적용할 수 없어요.");
      actual = actual.toDecimalPlaces(claim.decimalPlaces);
    }
    const expected = math.bignumber(claim.expected);
    // Explicit limited tolerance absorbs decimal notation, not a materially wrong answer.
    const delta = actual.minus(expected).abs();
    const scale = actual.abs().gt(expected.abs()) ? actual.abs() : expected.abs();
    const tolerance = scale.isZero() ? math.bignumber("1e-34") : scale.mul("1e-10");
    if (delta.gt(tolerance)) throw new Error("수치 검산 결과와 제시한 답이 일치하지 않아요.");
    const numbers = answer.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/gu) ?? [];
    if (!numbers.some((n) => math.bignumber(n).minus(expected).abs().lte(tolerance)))
      throw new Error("검산한 수치가 실제 답안에 없어요.");
    return { expression: claim.expression, result: actual.toString() };
  });
}
