/**
 * eslint-rules/error-message-boundary.js
 *
 * Enforces the source-level use of the shared unknown-to-message boundary.
 * It catches the duplicated native-Error/message/String ternary and the
 * equivalent adjacent if/return form, without conflating error
 * classification, identity-preserving wrapping, or domain-specific
 * diagnostics with pure message extraction.
 *
 * Syntactic coverage is intentionally explicit: this rule does not infer
 * arbitrary aliases, helper wrappers, computed property access, or custom
 * coercion functions. Those shapes still require review.
 *
 * License: Public Domain (The Unlicense)
 */

/** @type {import('eslint').Rule.RuleModule} */
export const errorMessageBoundary = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Route unknown error-to-message conversion through errorToMessage.',
    },
    schema: [],
    messages: {
      useBoundary:
        'Use errorToMessage({{name}}) for the shared unknown-to-message contract; keep classification and caller-specific formatting at their owners.',
    },
  },

  create(context) {
    function identifierName(node) {
      return node?.type === 'Identifier' ? node.name : null;
    }

    function errorInstanceName(test) {
      if (
        test?.type !== 'BinaryExpression' ||
        test.operator !== 'instanceof' ||
        identifierName(test.right) !== 'Error'
      ) {
        return null;
      }
      return identifierName(test.left);
    }

    function isErrorMessage(expression, name) {
      return expression?.type === 'MemberExpression' &&
        expression.computed === false &&
        expression.property?.type === 'Identifier' &&
        expression.property.name === 'message' &&
        identifierName(expression.object) === name;
    }

    function isStringConversion(expression, name) {
      return expression?.type === 'CallExpression' &&
        expression.optional !== true &&
        identifierName(expression.callee) === 'String' &&
        expression.arguments.length === 1 &&
        identifierName(expression.arguments[0]) === name;
    }

    function returnExpression(statement) {
      if (statement?.type === 'ReturnStatement') return statement.argument;
      if (
        statement?.type === 'BlockStatement' &&
        statement.body.length === 1 &&
        statement.body[0].type === 'ReturnStatement'
      ) {
        return statement.body[0].argument;
      }
      return null;
    }

    function report(node, name) {
      context.report({
        node,
        messageId: 'useBoundary',
        data: { name },
      });
    }

    return {
      ConditionalExpression(node) {
        const name = errorInstanceName(node.test);
        if (
          name &&
          isErrorMessage(node.consequent, name) &&
          isStringConversion(node.alternate, name)
        ) {
          report(node, name);
        }
      },

      BlockStatement(node) {
        const body = node.body;
        for (let index = 0; index < body.length; index += 1) {
          const statement = body[index];
          if (statement.type !== 'IfStatement') continue;

          const name = errorInstanceName(statement.test);
          if (!name) continue;

          const messageReturn = returnExpression(statement.consequent);
          if (!isErrorMessage(messageReturn, name)) continue;

          if (statement.alternate !== null) {
            if (isStringConversion(returnExpression(statement.alternate), name)) {
              report(statement, name);
            }
            continue;
          }

          const following = body[index + 1];
          if (
            following?.type === 'ReturnStatement' &&
            isStringConversion(following.argument, name)
          ) {
            report(statement, name);
          }
        }
      },
    };
  },
};
