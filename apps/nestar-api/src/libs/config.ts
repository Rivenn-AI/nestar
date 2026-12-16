import { ObjectId } from 'bson';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';

export const availableAgentSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews', 'memberRank'];
export const availableMemberSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews'];

//** IMAGE CONFIGURATION */

export const validMimeTypes = ['image/png', 'image/jpg', 'image/jpeg']; //ruxsat etilgan typelar

export const getSerialForImage = (filename: string) => {
	//rasm faylining nomini UUID orqali unique (takrorlanmaydigan) nomga almashtirish.
	const ext = path.parse(filename).ext; //fayl nomini qismlarga ajratadi va .ext orqali uning kengaytmasini oladi.
	return uuidv4() + ext; //random unique ID yaratadi.
};

export const shapeIntoMongoObjectId = (target: any) => {
	return typeof target === 'string' ? new ObjectId(target) : target;
};
