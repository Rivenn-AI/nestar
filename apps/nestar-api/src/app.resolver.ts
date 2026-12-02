import { Query, Resolver } from '@nestjs/graphql';

@Resolver()
export class AppResolver {
	@Query(() => String)
	public sayHello(): string {
		return 'Graphql API Server';
	}
	@Query(() => String)
	public greet(): string {
		return 'Hello Mit-9';
	}
}
