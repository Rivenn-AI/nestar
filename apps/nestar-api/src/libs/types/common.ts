import type { ObjectId } from 'mongoose';

export interface T {
	[key: string]: any;
}

export interface StatisticsModifier {
	_id: ObjectId;
	targetKey: string; //qaysi ustun uzgarshi
	modifier: number;
}
