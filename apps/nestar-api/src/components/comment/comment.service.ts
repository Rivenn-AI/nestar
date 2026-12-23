import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { MemberService } from '../member/member.service';
import { PropertyService } from '../property/property.service';
import { BoardArticleService } from '../board-article/board-article.service';
import { CommentInput, CommentsInquiry } from '../../libs/dto/comment/comment.input';
import { Direction, Message } from '../../libs/enums/common.enum';
import { CommentGroup, CommentStatus } from '../../libs/enums/comment.enum';
import { CommentUpdate } from '../../libs/dto/comment/comment.update';
import { Comment, Comments } from '../../libs/dto/comment/comment';
import { lookupMember, shapeIntoMongoObjectId } from '../../libs/config';
import { T } from '../../libs/types/common';
@Injectable()
export class CommentService {
	constructor(
		@InjectModel('Comment')
		private readonly commentModel: Model<Comment>,
		private readonly memberService: MemberService,
		private readonly propertyService: PropertyService,
		private readonly boardArticleService: BoardArticleService,
	) {}
	public async createComment(memberId: ObjectId, input: CommentInput): Promise<Comment> {
		input.memberId = memberId;

		// comment yoziladigan obyekt mavjud va ACTIVE ekanini tekshirish (topilmasa NO_DATA_FOUND tashlanadi)
		await this.checkCommentTarget(input.commentGroup, input.commentRefId);

		let result = null;
		try {
			result = await this.commentModel.create(input);
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);
		}
		if (!result) throw new InternalServerErrorException(Message.CREATE_FAILED);

		await this.commentStatsEditor(input.commentGroup, input.commentRefId, 1);

		return result;
	}

	public async updateComment(memberId: ObjectId, input: CommentUpdate): Promise<Comment> {
		const { _id } = input;

		const result = await this.commentModel.findOneAndUpdate(
			{
				_id: _id,
				memberId: memberId,
				commentStatus: CommentStatus.ACTIVE,
			},
			input,
			{
				new: true,
			},
		);

		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);

		// comment o'chirilgan bo'lsa, hisoblagichni kamaytirish
		if (input.commentStatus === CommentStatus.DELETE) {
			await this.commentStatsEditor(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	public async getComments(memberId: ObjectId, input: CommentsInquiry): Promise<Comments> {
		const { commentRefId } = input.search;

		const match: T = {
			commentRefId: shapeIntoMongoObjectId(commentRefId),
			commentStatus: CommentStatus.ACTIVE,
		};

		const sort: T = {
			[input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC,
		};

		const result: Comments[] = await this.commentModel.aggregate([
			{ $match: match },
			{ $sort: sort },
			{
				$facet: {
					list: [
						{ $skip: (input.page - 1) * input.limit },
						{ $limit: input.limit },
						// meLiked
						lookupMember,
						{ $unwind: { path: '$memberData', preserveNullAndEmptyArrays: true } },
					],
					metaCounter: [{ $count: 'total' }],
				},
			},
		]);

		// $facet doim bitta element qaytaradi; comment bo'lmasa bo'sh ro'yxat qaytadi
		return result[0];
	}

	public async removeCommentByAdmin(input: ObjectId): Promise<Comment> {
		const result = await this.commentModel.findByIdAndDelete(input);
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);

		// oldin DELETE qilinmagan bo'lsa, hisoblagich hali kamaymagan
		if (result.commentStatus === CommentStatus.ACTIVE) {
			await this.commentStatsEditor(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	private async checkCommentTarget(commentGroup: CommentGroup, commentRefId: ObjectId): Promise<void> {
		// memberId = null: view yozilmaydi, faqat ACTIVE obyekt qidiriladi
		switch (commentGroup) {
			case CommentGroup.PROPERTY:
				await this.propertyService.getProperty(null, commentRefId);
				break;
			case CommentGroup.ARTICLE:
				await this.boardArticleService.getBoardArticle(null, commentRefId);
				break;
			case CommentGroup.MEMBER:
				await this.memberService.getMember(null, commentRefId);
				break;
		}
	}

	private async commentStatsEditor(group: CommentGroup, refId: ObjectId, modifier: number) {
		switch (group) {
			case CommentGroup.PROPERTY:
				return this.propertyService.propertyStatsEditor({ _id: refId, targetKey: 'propertyComments', modifier });
			case CommentGroup.ARTICLE:
				return this.boardArticleService.boardArticleStatsEditor({ _id: refId, targetKey: 'articleComments', modifier });
			case CommentGroup.MEMBER:
				return this.memberService.memberStatsEditor({ _id: refId, targetKey: 'memberComments', modifier });
		}
	}
}
