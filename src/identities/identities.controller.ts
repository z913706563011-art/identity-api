import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IdentitiesService } from './identities.service';
import { ResolveIdentityDto } from './resolve-identity.dto';

@ApiTags('identities')
@Controller('identities')
export class IdentitiesController {
  constructor(private readonly identities: IdentitiesService) {}

  @Post()
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The UUID v4 persisted for this ordered pair',
    schema: {
      type: 'object',
      required: ['userID'],
      properties: { userID: { type: 'string', format: 'uuid' } },
      additionalProperties: false,
    },
  })
  @ApiBadRequestResponse({ description: 'A request parameter is missing or invalid' })
  @ApiServiceUnavailableResponse({ description: 'Database is temporarily unavailable' })
  resolve(@Body() body: ResolveIdentityDto): Promise<{ userID: string }> {
    return this.identities.resolve(body.id1, body.id2);
  }
}
