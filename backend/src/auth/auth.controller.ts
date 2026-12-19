import { Controller, Get } from '@nestjs/common';

@Controller('auth')
export class AuthController {
  @Get('me')
  getMe() {
    return {
      authenticated: true,
      user: {
        id: 'owner',
        role: 'owner',
      },
    };
  }
}
