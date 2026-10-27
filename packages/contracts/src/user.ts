export interface UserDto {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface CreateUserInput {
  email: string;
  name: string;
}

export interface UserCreatedEvent {
  id: string;
  email: string;
  name: string;
  occurredAt: string;
}

export interface UserDeletedEvent {
  id: string;
  occurredAt: string;
}
