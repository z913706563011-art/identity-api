import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';

export class ResolveIdentityDto {
  @ApiProperty({ example: 'ABC123', minLength: 1, maxLength: 128 })
  @IsString()
  @Matches(/\S/u, { message: 'id1 must contain a non-whitespace character' })
  @MaxLength(128)
  id1!: string;

  @ApiProperty({ example: 'XYZ456', minLength: 1, maxLength: 128 })
  @IsString()
  @Matches(/\S/u, { message: 'id2 must contain a non-whitespace character' })
  @MaxLength(128)
  id2!: string;
}
