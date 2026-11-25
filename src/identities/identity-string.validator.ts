import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'identityString', async: false })
export class IdentityStringConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !/\S/u.test(value)) return false;
    const characters = Array.from(value);
    return (
      characters.length <= 128 &&
      characters.every((character) => {
        const point = character.codePointAt(0)!;
        return point < 0xd800 || point > 0xdfff;
      })
    );
  }

  defaultMessage(args: ValidationArguments): string {
    return (
      args.property +
      ' must contain 1 to 128 well-formed Unicode characters and a non-whitespace character'
    );
  }
}
