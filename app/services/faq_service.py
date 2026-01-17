from sqlalchemy.orm import Session
from app.repositories.faq_repository import FaqRepository
from app.dto.faq_dto import FaqCreateDTO, FaqUpdateDTO

class FaqService:

    def __init__(self, db: Session):
        self.repo = FaqRepository(db)

    def get_all(self):
        return self.repo.get_all()

    def get_by_id(self, faq_id: int):
        return self.repo.get_by_id(faq_id)

    def create(self, data: FaqCreateDTO):
        return self.repo.create(data)

    def update(self, faq_id: int, data: FaqUpdateDTO):
        faq = self.repo.get_by_id(faq_id)
        if not faq:
            return None
        return self.repo.update(faq, data)

    def delete(self, faq_id: int):
        faq = self.repo.get_by_id(faq_id)
        if not faq:
            return False
        self.repo.delete(faq)
        return True

