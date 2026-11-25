import { ApiProperty } from '@nestjs/swagger';
import { Validate } from 'class-validator';
import { IdentityStringConstraint } from './identity-string.validator';

export class ResolveIdentityDto {
  @ApiProperty({ example: 'ABC123', minLength: 1, maxLength: 128 })
  @Validate(IdentityStringConstraint)
  id1!: string;

  @ApiProperty({ example: 'XYZ456', minLength: 1, maxLength: 128 })
  @Validate(IdentityStringConstraint)
  id2!: string;
}
